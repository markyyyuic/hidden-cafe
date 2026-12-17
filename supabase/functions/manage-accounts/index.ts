import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
}

const moduleKeys = [
  "dashboard",
  "pos",
  "products",
  "inventory",
  "transactions",
  "employees",
  "reports",
  "settings",
] as const

type ModuleKey = typeof moduleKeys[number]
type EmployeeRole = "manager" | "cashier" | "barista"
type EmployeeStatus = "active" | "inactive"
type RequestBody = Record<string, unknown>

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function isRecord(value: unknown): value is RequestBody {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readString(body: RequestBody, key: string, label = key): string {
  const value = body[key]
  if (typeof value !== "string" || value.trim() === "") {
    throw new HttpError(400, `${label} is required.`)
  }
  return value.trim()
}

function readOptionalString(body: RequestBody, key: string): string {
  const value = body[key]
  return typeof value === "string" ? value.trim() : ""
}

function readRole(value: unknown): EmployeeRole {
  if (value !== "manager" && value !== "cashier" && value !== "barista") {
    throw new HttpError(400, "Choose a valid employee role.")
  }
  return value
}

function readStatus(value: unknown): EmployeeStatus {
  if (value !== "active" && value !== "inactive") {
    throw new HttpError(400, "Choose a valid employee status.")
  }
  return value
}

function readModuleKeys(value: unknown): ModuleKey[] {
  if (!Array.isArray(value)) {
    throw new HttpError(400, "Module access must contain only supported modules.")
  }
  const keys: ModuleKey[] = []
  for (const entry of value) {
    const moduleKey = moduleKeys.find((supportedModule) => supportedModule === entry)
    if (!moduleKey) throw new HttpError(400, "Module access must contain only supported modules.")
    keys.push(moduleKey)
  }
  if (new Set(keys).size !== keys.length) throw new HttpError(400, "Module access cannot contain duplicates.")
  return keys
}

function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Enter a valid email address.")
  }
  return email
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

function getRedirectTo(request: Request): string {
  const origin = Deno.env.get("APP_ORIGIN")?.trim() || request.headers.get("origin")
  if (!origin) throw new HttpError(400, "The invitation request must come from the application.")

  let url: URL
  try {
    url = new URL(origin)
  } catch {
    throw new HttpError(400, "The application origin is invalid.")
  }

  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new HttpError(400, "Invitations must be requested from HTTPS or localhost.")
  }
  return new URL("/complete-invite", url.origin).toString()
}

function createAdminClient() {
  const url = Deno.env.get("SUPABASE_URL")
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!url || !serviceRoleKey) {
    throw new HttpError(503, "Supabase server credentials are not available to the account service.")
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function requireDeveloper(admin: ReturnType<typeof createAdminClient>, request: Request) {
  const authorization = request.headers.get("authorization")
  if (!authorization?.startsWith("Bearer ")) throw new HttpError(401, "Sign in with the Developer account.")

  const { data, error } = await admin.auth.getUser(authorization.slice("Bearer ".length))
  if (error || !data.user) throw new HttpError(401, "Your sign-in session is invalid or expired.")
  if (data.user.app_metadata.is_developer !== true) throw new HttpError(403, "Developer access is required.")
}

async function getEmployeeProfile(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId)
  if (userError || !userData.user) throw new HttpError(404, "The Auth account was not found.")
  if (userData.user.app_metadata.is_developer === true) {
    throw new HttpError(403, "The Developer account cannot be managed as an employee.")
  }

  const { data: profile, error } = await admin
    .from("employee_profiles")
    .select("user_id, branch_id, role, status")
    .eq("user_id", userId)
    .maybeSingle()
  if (error) throw new HttpError(500, `Unable to load the employee profile: ${error.message}`)
  if (!profile) throw new HttpError(404, "The employee profile was not found.")
  return profile
}

async function assertAnotherActiveManager(
  admin: ReturnType<typeof createAdminClient>,
  branchId: string,
  excludingUserId: string,
) {
  const { data: manager, error } = await admin
    .from("employee_profiles")
    .select("user_id")
    .eq("branch_id", branchId)
    .eq("role", "manager")
    .eq("status", "active")
    .neq("user_id", excludingUserId)
    .limit(1)
    .maybeSingle()
  if (error) throw new HttpError(500, `Unable to verify active managers: ${error.message}`)
  if (!manager) throw new HttpError(409, "Add or activate another manager before removing the last active manager.")
}

async function inviteUser(
  admin: ReturnType<typeof createAdminClient>,
  request: Request,
  email: string,
  fullName: string,
) {
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    redirectTo: getRedirectTo(request),
  })
  if (error) throw new HttpError(400, `Supabase could not send the invitation: ${error.message}`)
  if (!data.user) throw new HttpError(500, "Supabase did not return the invited account.")
  return data.user
}

async function removeNewBranch(admin: ReturnType<typeof createAdminClient>, branchId: string) {
  const { error: settingsError } = await admin.from("branch_settings").delete().eq("branch_id", branchId)
  if (settingsError) throw new Error(`Branch settings cleanup failed: ${settingsError.message}`)
  const { error: branchError } = await admin.from("branches").delete().eq("id", branchId)
  if (branchError) throw new Error(`Branch cleanup failed: ${branchError.message}`)
}

async function createEmployee(
  admin: ReturnType<typeof createAdminClient>,
  request: Request,
  body: RequestBody,
) {
  const email = normalizeEmail(readString(body, "email", "Employee email"))
  const fullName = readString(body, "fullName", "Employee name")
  const role = readRole(body.role)
  const permissions = readModuleKeys(body.moduleKeys)
  const { data: branches, error: branchListError } = await admin
    .from("branches")
    .select("id, name")
    .order("created_at", { ascending: true })
  if (branchListError) throw new HttpError(500, `Unable to load branches: ${branchListError.message}`)

  let branchId: string
  let branchName: string
  let createdBranchId: string | null = null

  if (branches.length === 0) {
    if (role !== "manager") throw new HttpError(400, "The first employee must be the branch manager.")
    const name = readString(body, "branchName", "Shop name")
    const { data: branch, error } = await admin
      .from("branches")
      .insert({
        name,
        address: readOptionalString(body, "address"),
        contact_number: readOptionalString(body, "contactNumber"),
      })
      .select("id, name")
      .single()
    if (error) throw new HttpError(500, `Unable to create the branch: ${error.message}`)
    branchId = branch.id
    branchName = branch.name
    createdBranchId = branch.id

    const { error: settingsError } = await admin.from("branch_settings").insert({ branch_id: branch.id })
    if (settingsError) {
      try {
        await removeNewBranch(admin, branch.id)
      } catch (cleanupError) {
        throw new HttpError(500, `Unable to create branch settings: ${settingsError.message}. ${cleanupError instanceof Error ? cleanupError.message : "Branch cleanup failed."}`)
      }
      throw new HttpError(500, `Unable to create branch settings: ${settingsError.message}`)
    }
  } else {
    branchId = readString(body, "branchId", "Branch")
    const branch = branches.find((candidate) => candidate.id === branchId)
    if (!branch) throw new HttpError(404, "The selected branch was not found.")
    branchName = branch.name
  }

  try {
    const { data: activeManager, error: managerError } = await admin
      .from("employee_profiles")
      .select("user_id")
      .eq("branch_id", branchId)
      .eq("role", "manager")
      .eq("status", "active")
      .limit(1)
      .maybeSingle()
    if (managerError) throw new HttpError(500, `Unable to verify branch managers: ${managerError.message}`)
    if (role === "manager" && activeManager) throw new HttpError(409, "This branch already has an active manager.")
    if (role !== "manager" && !activeManager) throw new HttpError(409, "Invite an active branch manager before adding staff.")

    const user = await inviteUser(admin, request, email, fullName)
    const { error: profileError } = await admin.rpc("developer_create_employee_profile", {
      p_user_id: user.id,
      p_branch_id: branchId,
      p_full_name: fullName,
      p_role: role,
      p_module_keys: permissions,
    })
    if (profileError) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(user.id)
      const cleanupMessage = cleanupError ? ` Auth account cleanup also failed: ${cleanupError.message}` : ""
      throw new HttpError(500, `Invitation was sent, but the employee profile could not be created: ${profileError.message}.${cleanupMessage}`)
    }
    return { message: `${roleLabels[role]} invitation sent for ${branchName}.` }
  } catch (error: unknown) {
    if (createdBranchId) {
      try {
        await removeNewBranch(admin, createdBranchId)
      } catch (cleanupError) {
        const cause = error instanceof Error ? error.message : "The employee invitation failed."
        throw new HttpError(500, `${cause} ${cleanupError instanceof Error ? cleanupError.message : "Branch cleanup failed."}`)
      }
    }
    throw error
  }
}

const roleLabels: Record<EmployeeRole, string> = {
  manager: "Manager",
  cashier: "Cashier",
  barista: "Barista",
}

async function listStaff(admin: ReturnType<typeof createAdminClient>) {
  const { data: branches, error: branchError } = await admin
    .from("branches")
    .select("id, name")
    .order("created_at", { ascending: true })
  if (branchError) throw new HttpError(500, `Unable to load branches: ${branchError.message}`)

  const { data: profiles, error: profileError } = await admin
    .from("employee_profiles")
    .select("user_id, branch_id, email, full_name, role, status")
    .order("full_name", { ascending: true })
  if (profileError) throw new HttpError(500, `Unable to load staff accounts: ${profileError.message}`)

  const { data: permissions, error: permissionError } = await admin
    .from("employee_module_permissions")
    .select("user_id, module_key")
    .eq("enabled", true)
  if (permissionError) throw new HttpError(500, `Unable to load module access: ${permissionError.message}`)

  const permissionMap = new Map<string, ModuleKey[]>()
  for (const permission of permissions) {
    const moduleKey = moduleKeys.find((supportedModule) => supportedModule === permission.module_key)
    if (moduleKey) {
      const userModules = permissionMap.get(permission.user_id) ?? []
      userModules.push(moduleKey)
      permissionMap.set(permission.user_id, userModules)
    }
  }

  return {
    branches,
    staff: profiles.map((profile) => ({
      ...profile,
      module_keys: permissionMap.get(profile.user_id) ?? [],
    })),
  }
}

async function updateEmployee(admin: ReturnType<typeof createAdminClient>, body: RequestBody) {
  const userId = readString(body, "userId", "Employee")
  const fullName = readString(body, "fullName", "Employee name")
  const role = readRole(body.role)
  const permissions = readModuleKeys(body.moduleKeys)
  const profile = await getEmployeeProfile(admin, userId)

  if (profile.status === "active" && profile.role === "manager" && role !== "manager") {
    await assertAnotherActiveManager(admin, profile.branch_id, userId)
  }
  if (role === "manager" && profile.role !== "manager") {
    const { data: existingManager, error } = await admin
      .from("employee_profiles")
      .select("user_id")
      .eq("branch_id", profile.branch_id)
      .eq("role", "manager")
      .eq("status", "active")
      .neq("user_id", userId)
      .limit(1)
      .maybeSingle()
    if (error) throw new HttpError(500, `Unable to verify branch managers: ${error.message}`)
    if (existingManager) throw new HttpError(409, "This branch already has an active manager.")
  }

  const { error } = await admin.rpc("developer_update_employee_profile", {
    p_user_id: userId,
    p_full_name: fullName,
    p_role: role,
    p_module_keys: permissions,
  })
  if (error) throw new HttpError(400, `Unable to update the employee profile: ${error.message}`)
  return { message: `Updated access for ${fullName}.` }
}

async function setEmployeeStatus(admin: ReturnType<typeof createAdminClient>, body: RequestBody) {
  const userId = readString(body, "userId", "Employee")
  const status = readStatus(body.status)
  const profile = await getEmployeeProfile(admin, userId)
  if (profile.status === status) return { message: `This account is already ${status}.` }

  if (status === "inactive" && profile.role === "manager") {
    await assertAnotherActiveManager(admin, profile.branch_id, userId)
  }
  if (status === "active" && profile.role === "manager") {
    const { data: activeManager, error } = await admin
      .from("employee_profiles")
      .select("user_id")
      .eq("branch_id", profile.branch_id)
      .eq("role", "manager")
      .eq("status", "active")
      .neq("user_id", userId)
      .limit(1)
      .maybeSingle()
    if (error) throw new HttpError(500, `Unable to verify branch managers: ${error.message}`)
    if (activeManager) throw new HttpError(409, "This branch already has an active manager.")
  }
  if (status === "inactive") {
    const { error: profileError } = await admin
      .from("employee_profiles")
      .update({ status })
      .eq("user_id", userId)
    if (profileError) throw new HttpError(500, `Unable to deactivate the employee profile: ${profileError.message}`)

    const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" })
    if (banError) {
      throw new HttpError(500, `The profile is inactive and application data access is blocked, but the Auth sign-in ban failed: ${banError.message}`)
    }
  } else {
    const { error: unbanError } = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" })
    if (unbanError) throw new HttpError(500, `Unable to restore Auth sign-in: ${unbanError.message}`)

    const { error: profileError } = await admin
      .from("employee_profiles")
      .update({ status })
      .eq("user_id", userId)
    if (profileError) {
      throw new HttpError(500, `Auth sign-in is enabled, but the employee profile remains inactive: ${profileError.message}`)
    }
  }

  return { message: `${profile.role === "manager" ? "Manager" : "Employee"} account ${status === "active" ? "activated" : "deactivated"}.` }
}

async function handleRequest(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405)

  try {
    let value: unknown
    try {
      value = await request.json()
    } catch {
      throw new HttpError(400, "Request body must be valid JSON.")
    }
    if (!isRecord(value)) throw new HttpError(400, "Request body must be a JSON object.")

    const admin = createAdminClient()
    await requireDeveloper(admin, request)
    const action = readString(value, "action", "Action")

    if (action === "list-staff") return jsonResponse(await listStaff(admin))
    if (action === "create-employee") return jsonResponse(await createEmployee(admin, request, value))
    if (action === "update-employee") return jsonResponse(await updateEmployee(admin, value))
    if (action === "set-employee-status") return jsonResponse(await setEmployeeStatus(admin, value))
    throw new HttpError(400, "Unsupported staff-management operation.")
  } catch (error: unknown) {
    if (error instanceof HttpError) return jsonResponse({ error: error.message }, error.status)
    return jsonResponse({ error: error instanceof Error ? error.message : "The staff-management service failed unexpectedly." }, 500)
  }
}

Deno.serve(handleRequest)
