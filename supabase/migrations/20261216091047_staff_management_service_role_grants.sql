revoke truncate, references, trigger
on table public.branches, public.branch_settings, public.employee_profiles,
  public.employee_module_permissions, public.developer_account
from public, anon, authenticated, service_role;

revoke all on table public.developer_account from service_role;

grant select, insert, delete on table public.branches to service_role;
grant insert, delete on table public.branch_settings to service_role;
grant select, update on table public.employee_profiles to service_role;
grant select on table public.employee_module_permissions to service_role;
