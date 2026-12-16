import { Save } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import FormField from '@/components/shared/FormField'
import PageHeading from '@/components/shared/PageHeading'
import { Button, Card, Input, useToast } from '@/components/ui'
import { useAuth } from '@/features/auth/useAuth'
import { getCurrentBranchContext, invalidateBranchContextCache, type BranchContext } from '@/lib/branch-context'
import { invalidateCachedRequests } from '@/lib/request-cache'
import { requireSupabaseClient } from '@/lib/supabase'

export default function SettingsPage() {
  const { status, user } = useAuth()
  const { success: toastSuccess, error: toastError } = useToast()
  const [context, setContext] = useState<BranchContext | null>(null)
  const [shopName, setShopName] = useState('')
  const [address, setAddress] = useState('')
  const [contactNumber, setContactNumber] = useState('')
  const [receiptHeader, setReceiptHeader] = useState('')
  const [receiptFooter, setReceiptFooter] = useState('')
  const [timezone, setTimezone] = useState('')
  const [language, setLanguage] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    let active = true
    async function loadSettings() {
      setLoading(true)
      setError('')
      try {
        const result = await getCurrentBranchContext()
        if (!active) return
        setContext(result)
        setShopName(result.branch.name)
        setAddress(result.branch.address)
        setContactNumber(result.branch.contact_number)
        setReceiptHeader(result.settings?.receipt_header ?? '')
        setReceiptFooter(result.settings?.receipt_footer ?? '')
        setTimezone(result.settings?.timezone ?? '')
        setLanguage(result.settings?.language ?? '')
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load shop settings.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadSettings()
    return () => { active = false }
  }, [status, user?.id])

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!context) return
    setError('')
    setSaving(true)

    let settingsSaved = false
    try {
      try {
        new Intl.DateTimeFormat('en', { timeZone: timezone })
      } catch {
        setError('Enter a valid IANA time zone, such as Asia/Manila.')
        return
      }

      const client = requireSupabaseClient()
      const { data: updatedBranch, error: branchError } = await client
        .from('branches')
        .update({ name: shopName.trim(), address: address.trim(), contact_number: contactNumber.trim() })
        .eq('id', context.branch.id)
        .select('id')
        .maybeSingle()
      if (branchError) throw branchError
      if (!updatedBranch) throw new Error('The shop information was not saved. Check your Settings permission.')

      const { data: updatedSettings, error: settingsError } = await client
        .from('branch_settings')
        .upsert({
          branch_id: context.branch.id,
          receipt_header: receiptHeader.trim(),
          receipt_footer: receiptFooter.trim(),
          timezone: timezone.trim(),
          language: language.trim(),
        }, { onConflict: 'branch_id' })
        .select('branch_id')
        .single()
      if (settingsError) {
        throw new Error(`Shop information was saved, but receipt and general settings were not: ${settingsError.message}`)
      }
      if (!updatedSettings) throw new Error('Shop information was saved, but the settings row could not be confirmed.')

      settingsSaved = true
      invalidateBranchContextCache()
      invalidateCachedRequests('dashboard:', 'reports:')
      setContext(await getCurrentBranchContext())
      toastSuccess('Settings saved', 'Shop details, receipt text, and general settings were updated.')
    } catch (saveError: unknown) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to save settings.'
      toastError(
        settingsSaved ? 'Settings saved, but refresh failed' : 'Settings were not saved',
        message,
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeading title="Settings" description="Manage Hidden Cafe shop details, receipt text, and business time zone." />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved settings…</p> : (
        <form className="grid gap-5 xl:grid-cols-2" onSubmit={(event) => { void saveSettings(event) }}>
          <Card className="p-5 sm:p-6">
            <h2 className="font-semibold">Shop information</h2>
            <p className="mt-1 text-xs text-muted-foreground">These details are shown in the application and receipts.</p>
            <div className="mt-5 grid gap-4">
              <FormField label="Shop name">{(id) => <Input id={id} value={shopName} onChange={(event) => setShopName(event.currentTarget.value)} required />}</FormField>
              <FormField label="Address">{(id) => <Input id={id} value={address} onChange={(event) => setAddress(event.currentTarget.value)} placeholder="Shop address" />}</FormField>
              <FormField label="Contact number">{(id) => <Input id={id} value={contactNumber} onChange={(event) => setContactNumber(event.currentTarget.value)} />}</FormField>
            </div>
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="font-semibold">Receipt settings</h2>
            <p className="mt-1 text-xs text-muted-foreground">Receipt header and footer appear on printed transaction receipts.</p>
            <div className="mt-5 grid gap-4">
              <FormField label="Receipt header">{(id) => <Input id={id} value={receiptHeader} onChange={(event) => setReceiptHeader(event.currentTarget.value)} placeholder="Alfresco by the Road" />}</FormField>
              <FormField label="Receipt footer">{(id) => <Input id={id} value={receiptFooter} onChange={(event) => setReceiptFooter(event.currentTarget.value)} placeholder="Thank you for visiting!" />}</FormField>
              <FormField label="Currency">{(id) => <Input id={id} value={context?.settings?.currency_code ?? ''} readOnly aria-readonly="true" />}</FormField>
            </div>
          </Card>
          <Card className="p-5 sm:p-6 xl:col-span-2">
            <h2 className="font-semibold">General application</h2>
            <p className="mt-1 text-xs text-muted-foreground">Used for business-day reports and date formatting.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <FormField label="Language">{(id) => <Input id={id} value={language} onChange={(event) => setLanguage(event.currentTarget.value)} placeholder="en-PH" required />}</FormField>
              <FormField label="Time zone">{(id) => <Input id={id} value={timezone} onChange={(event) => setTimezone(event.currentTarget.value)} placeholder="Asia/Manila" required />}</FormField>
            </div>
          </Card>
          <div className="flex justify-end xl:col-span-2"><Button type="submit" disabled={saving || !context}><Save size={16} /> {saving ? 'Saving…' : 'Save settings'}</Button></div>
        </form>
      )}
    </>
  )
}
