import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const developerEmail = process.env.DEVELOPER_EMAIL?.trim().toLowerCase()
const appOrigin = process.env.APP_ORIGIN?.trim() || 'http://localhost:5173'

if (!supabaseUrl || !serviceRoleKey || !developerEmail) {
  throw new Error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and DEVELOPER_EMAIL in the local environment.')
}

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(developerEmail)) {
  throw new Error('DEVELOPER_EMAIL must be a valid email address.')
}

const origin = new URL(appOrigin)
if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) {
  throw new Error('APP_ORIGIN must use HTTPS, except for localhost development.')
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function findDeveloperOrEmail() {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw new Error(`Unable to verify existing accounts: ${error.message}`)
    if (data.users.some((user) => user.app_metadata.is_developer === true)) {
      throw new Error('A Developer account already exists. This setup script can only be used once.')
    }
    if (data.users.some((user) => user.email?.toLowerCase() === developerEmail)) {
      throw new Error('An Auth account already uses DEVELOPER_EMAIL. Choose an unused email or contact the project administrator.')
    }
    if (data.users.length < 1000) return
  }
}

await findDeveloperOrEmail()

const { data: invitation, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(developerEmail, {
  data: { full_name: 'Developer' },
  redirectTo: new URL('/complete-invite', origin.origin).toString(),
})

if (inviteError) throw new Error(`Supabase could not send the Developer invitation: ${inviteError.message}`)
if (!invitation.user) throw new Error('Supabase did not return the invited Developer account.')

const userId = invitation.user.id
let claimCreated = false

try {
  const { error: claimError } = await supabase.rpc('claim_developer_account', { p_user_id: userId })
  if (claimError) throw new Error(`Unable to claim the single Developer account: ${claimError.message}`)
  claimCreated = true

  const { error: metadataError } = await supabase.auth.admin.updateUserById(userId, {
    app_metadata: { ...invitation.user.app_metadata, is_developer: true },
  })
  if (metadataError) throw new Error(`The invitation was sent, but Developer access could not be assigned: ${metadataError.message}`)
} catch (error) {
  const cleanupErrors = []
  if (claimCreated) {
    const { error: releaseError } = await supabase.rpc('release_developer_account', { p_user_id: userId })
    if (releaseError) cleanupErrors.push(`Developer claim cleanup failed: ${releaseError.message}`)
  }
  const { error: deleteError } = await supabase.auth.admin.deleteUser(userId)
  if (deleteError) cleanupErrors.push(`Auth account cleanup failed: ${deleteError.message}`)
  const cleanupMessage = cleanupErrors.length ? ` ${cleanupErrors.join(' ')}` : ''
  throw new Error(`${error instanceof Error ? error.message : 'Developer account setup failed.'}${cleanupMessage}`)
}

console.log('Developer invitation sent. Use the invitation email to set the account password.')
