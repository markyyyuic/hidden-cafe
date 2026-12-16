import { ArrowLeft, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import FormField from '@/components/shared/FormField'
import PageHeading from '@/components/shared/PageHeading'
import { useProductCatalog } from '@/features/products/useProductCatalog'
import ProductImageCropDialog from '@/features/products/ProductImageCropDialog'
import useImagePreview from '@/hooks/useImagePreview'
import { PRODUCT_CATEGORIES, type Product, type ProductCategory, type ProductImageFit, type ProductOptionGroup, type ProductVariant } from '@/types/coffee-shop'
import { parsePesoToMinorUnits } from '@/utils/currency'
import { Button, Card, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useToast } from '@/components/ui'

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

type OptionGroupDraft = { id: string; name: string; values: string }
type CropSource = { file: File; url: string }

function suggestedOptionGroups(category: ProductCategory): OptionGroupDraft[] {
  const groups = category === 'Coffee' || category === 'Signature Fusion Drinks'
    ? [{ name: 'Size', values: '12oz, 16oz' }, { name: 'Temperature', values: 'Hot, Cold' }]
    : category === 'Non-Coffee Refreshments'
      ? [{ name: 'Size', values: '12oz, 16oz' }]
      : []

  return groups.map((group) => ({ id: crypto.randomUUID(), ...group }))
}

function getGroupValues(group: OptionGroupDraft) {
  return group.values.split(',').map((value) => value.trim()).filter(Boolean)
}

function getOptionCombinations(groups: OptionGroupDraft[]) {
  return groups.reduce<Record<string, string>[]>(
    (combinations, group) => {
      const values = getGroupValues(group)
      if (!values.length) return []
      return combinations.flatMap((combination) =>
        values.map((value) => ({ ...combination, [group.name]: value })),
      )
    },
    [{}],
  )
}

function getCombinationKey(groups: OptionGroupDraft[], options: Record<string, string>) {
  return JSON.stringify(groups.map((group) => options[group.name] ?? ''))
}

function makeInitialState(product?: Product) {
  const groups = product?.optionGroups.map((group) => ({
    id: crypto.randomUUID(),
    name: group.name,
    values: group.values.join(', '),
  })) ?? []
  const prices = Object.fromEntries(
    (product?.variants ?? []).map((variant) => [
      getCombinationKey(groups, variant.options),
      (variant.priceMinorUnits / 100).toFixed(2),
    ]),
  )

  return { groups, prices }
}

export default function ProductFormPage({ mode }: { mode: 'add' | 'edit' }) {
  const { productId } = useParams()
  const navigate = useNavigate()
  const { success: toastSuccess, error: toastError } = useToast()
  const { error: catalogError, getProduct, loading: catalogLoading, saveProduct } = useProductCatalog()
  const existingProduct = mode === 'edit' && productId ? getProduct(productId) : undefined
  const initial = useMemo(() => makeInitialState(existingProduct), [existingProduct])
  const [name, setName] = useState(existingProduct?.name ?? '')
  const [category, setCategory] = useState<ProductCategory>(existingProduct?.category ?? PRODUCT_CATEGORIES[0])
  const [description, setDescription] = useState(existingProduct?.description ?? '')
  const [available, setAvailable] = useState(existingProduct?.available ?? true)
  const [status, setStatus] = useState<'active' | 'archived'>(existingProduct?.status ?? 'active')
  const [groups, setGroups] = useState<OptionGroupDraft[]>(initial.groups)
  const [variantPrices, setVariantPrices] = useState<Record<string, string>>(initial.prices)
  const [basePrice, setBasePrice] = useState(
    existingProduct?.variants[0]?.priceMinorUnits !== undefined
      ? (existingProduct.variants[0].priceMinorUnits / 100).toFixed(2)
      : '',
  )
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [cropSource, setCropSource] = useState<CropSource | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [imageFit, setImageFit] = useState<ProductImageFit>(existingProduct?.imageFit ?? 'cover')
  const [imageError, setImageError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const initializedProductId = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const title = mode === 'add' ? 'Add product' : 'Edit product'
  const combinations = useMemo(() => getOptionCombinations(groups), [groups])
  const localImagePreviewUrl = useImagePreview(imageFile)
  const imagePreviewUrl = localImagePreviewUrl ?? (removeImage ? null : existingProduct?.imageUrl ?? null)

  useEffect(() => {
    if (!cropSource) return
    return () => URL.revokeObjectURL(cropSource.url)
  }, [cropSource])

  useEffect(() => {
    if (!existingProduct || initializedProductId.current === existingProduct.id) return
    initializedProductId.current = existingProduct.id
    const state = makeInitialState(existingProduct)
    setName(existingProduct.name)
    setCategory(existingProduct.category)
    setDescription(existingProduct.description)
    setAvailable(existingProduct.available)
    setStatus(existingProduct.status)
    setGroups(state.groups)
    setVariantPrices(state.prices)
    setBasePrice((existingProduct.variants[0]?.priceMinorUnits ?? 0) > 0
      ? (existingProduct.variants[0].priceMinorUnits / 100).toFixed(2)
      : '0.00')
    setImageFit(existingProduct.imageFit)
  }, [existingProduct])

  function handleCategoryChange(value: string) {
    if (!PRODUCT_CATEGORIES.some((item) => item === value)) return
    const nextCategory = value as ProductCategory
    setCategory(nextCategory)
    if (groups.length === 0) setGroups(suggestedOptionGroups(nextCategory))
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return

    if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
      setImageError('Choose a JPG, PNG, or WebP image.')
      event.currentTarget.value = ''
      return
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setImageError('Image must be 5 MB or smaller.')
      event.currentTarget.value = ''
      return
    }

    setImageError('')
    setCropSource({ file, url: URL.createObjectURL(file) })
    event.currentTarget.value = ''
  }

  function updateGroup(groupId: string, field: 'name' | 'values', value: string) {
    setGroups((current) => current.map((group) => group.id === groupId ? { ...group, [field]: value } : group))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')

    if (imageError) {
      setFormError('Choose a supported image file before saving.')
      return
    }
    if (!name.trim()) {
      setFormError('Enter a product name.')
      return
    }
    if (!groups.length && parsePesoToMinorUnits(basePrice) === null) {
      setFormError('Enter a valid product price.')
      return
    }
    const optionNames = groups.map((group) => group.name.trim().toLowerCase())
    const hasDuplicateOptionNames = new Set(optionNames).size !== optionNames.length
    const hasInvalidOptionValues = groups.some((group) => {
      const values = getGroupValues(group)
      return values.length === 0 || new Set(values.map((value) => value.toLowerCase())).size !== values.length
    })
    if (groups.length && (!combinations.length || optionNames.some((name) => !name) || hasDuplicateOptionNames || hasInvalidOptionValues)) {
      setFormError('Each option group needs a name and at least one option.')
      return
    }

    const optionGroups: ProductOptionGroup[] = groups.map((group) => ({
      name: group.name.trim(),
      values: getGroupValues(group),
    }))
    const variants: ProductVariant[] = groups.length
      ? combinations.reduce<ProductVariant[]>((result, options) => {
          const priceMinorUnits = parsePesoToMinorUnits(variantPrices[getCombinationKey(groups, options)] ?? '')
          if (priceMinorUnits !== null) {
            const existingVariant = existingProduct?.variants.find((variant) =>
              getCombinationKey(groups, variant.options) === getCombinationKey(groups, options),
            )
            result.push({
              id: existingVariant?.id ?? crypto.randomUUID(),
              priceVersionId: existingVariant?.priceVersionId ?? '',
              options,
              priceMinorUnits,
            })
          }
          return result
        }, [])
      : [{
          id: existingProduct?.variants[0]?.id ?? crypto.randomUUID(),
          priceVersionId: existingProduct?.variants[0]?.priceVersionId ?? '',
          options: {},
          priceMinorUnits: parsePesoToMinorUnits(basePrice) ?? 0,
        }]

    if (groups.length && variants.length !== combinations.length) {
      setFormError('Enter a valid price for every configured variant.')
      return
    }

    const product: Product = {
      id: existingProduct?.id ?? crypto.randomUUID(),
      name: name.trim(),
      category,
      description: description.trim(),
      available,
      status,
      optionGroups,
      variants,
      imagePath: existingProduct?.imagePath ?? null,
      imageUrl: existingProduct?.imageUrl ?? null,
      imageFile,
      imageFit,
    }

    setSaving(true)
    try {
      await saveProduct(product, imageFile, removeImage, mode === 'add')
      toastSuccess(mode === 'add' ? 'Product created' : 'Product updated', `${name.trim()} was saved.`)
      navigate('/products')
    } catch (saveError: unknown) {
      toastError('Product save needs attention', saveError instanceof Error ? saveError.message : 'Unable to save the product.')
    } finally {
      setSaving(false)
    }
  }

  if (mode === 'edit' && catalogLoading) {
    return <p role="status" className="text-sm text-muted-foreground">Loading product…</p>
  }

  if (mode === 'edit' && !existingProduct) {
    return (
      <>
        <PageHeading title="Product not found" description={catalogError ?? 'This product could not be found in the current branch.'} />
        <Button asChild variant="outline"><Link to="/products"><ArrowLeft /> Back to products</Link></Button>
      </>
    )
  }

  return (
    <>
      <PageHeading
        title={title}
        description="Product details, prices, options, and images are saved to the Hidden Cafe menu."
        action={<Button asChild variant="outline"><Link to="/products"><ArrowLeft /> Back to products</Link></Button>}
      />
      <form className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]" onSubmit={handleSubmit}>
        <Card className="grid gap-5 p-5 sm:p-7">
          <FormField label="Product name">{(id) => <Input id={id} value={name} onChange={(event) => setName(event.currentTarget.value)} placeholder="e.g. House Latte" required />}</FormField>
          <FormField label="Category">{(id) => (
            <Select value={category} onValueChange={handleCategoryChange}>
              <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{PRODUCT_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
            </Select>
          )}</FormField>
          <FormField label="Description" hint="Optional short description shown with the menu item.">
            {(id) => <Input id={id} value={description} onChange={(event) => setDescription(event.currentTarget.value)} placeholder="Describe this menu item" />}
          </FormField>
          <FormField label="Availability">{(id) => (
            <Select value={available ? 'available' : 'unavailable'} onValueChange={(value) => setAvailable(value === 'available')}>
              <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="available">Available</SelectItem><SelectItem value="unavailable">Unavailable</SelectItem></SelectContent>
            </Select>
          )}</FormField>
          <FormField label="Product status">{(id) => (
            <Select value={status} onValueChange={(value) => {
              if (value === 'active' || value === 'archived') setStatus(value)
            }}>
              <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="archived">Archived</SelectItem></SelectContent>
            </Select>
          )}</FormField>

          <section className="grid gap-3 border-t border-border pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Product options &amp; prices</h2>
                <p className="mt-1 text-xs text-muted-foreground">Configure modifiers, separate option values with commas, and enter a price for each combination.</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setGroups((current) => [...current, { id: crypto.randomUUID(), name: '', values: '' }])}>
                <Plus /> Add option group
              </Button>
            </div>
            {groups.length === 0 ? (
              <FormField label="Price (PHP)">{(id) => (
                <Input id={id} type="number" min="0" step="0.01" value={basePrice} onChange={(event) => setBasePrice(event.currentTarget.value)} placeholder="Enter product price" required />
              )}</FormField>
            ) : (
              <>
                <div className="grid gap-3">
                  {groups.map((group) => (
                    <div key={group.id} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
                      <FormField label="Option name">{(id) => <Input id={id} value={group.name} onChange={(event) => updateGroup(group.id, 'name', event.currentTarget.value)} placeholder="e.g. Size" />}</FormField>
                      <FormField label="Options">{(id) => <Input id={id} value={group.values} onChange={(event) => updateGroup(group.id, 'values', event.currentTarget.value)} placeholder="12oz, 16oz" />}</FormField>
                      <Button type="button" variant="ghost" size="icon" aria-label="Remove option group" onClick={() => setGroups((current) => current.filter((item) => item.id !== group.id))}><Trash2 /></Button>
                    </div>
                  ))}
                </div>
                {combinations.length > 0 && (
                  <div className="grid gap-3 rounded-lg bg-muted/50 p-4 sm:grid-cols-2">
                    {combinations.map((options) => {
                      const key = getCombinationKey(groups, options)
                      const label = Object.values(options).join(' · ')
                      return (
                        <FormField key={key} label={`${label} — price (PHP)`}>
                          {(id) => <Input id={id} type="number" min="0" step="0.01" value={variantPrices[key] ?? ''} onChange={(event) => {
                            const value = event.currentTarget.value
                            setVariantPrices((current) => ({ ...current, [key]: value }))
                          }} placeholder="Enter variant price" required />}
                        </FormField>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </section>

          {formError && <p role="alert" className="text-sm font-medium text-destructive">{formError}</p>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-5">
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : mode === 'add' ? 'Add product' : 'Save changes'}</Button>
            <Button asChild variant="outline"><Link to="/products">Cancel</Link></Button>
          </div>
        </Card>

        <Card className="grid gap-4 p-5">
          <div>
            <h2 className="text-sm font-semibold">Product image</h2>
            <p className="mt-1 text-xs text-muted-foreground">JPG, PNG, or WebP · maximum 5 MB.</p>
          </div>
          <div className="grid aspect-[4/3] place-items-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40">
            {imagePreviewUrl
              ? <img src={imagePreviewUrl} alt="Product image preview" className={`h-full w-full ${imageFit === 'cover' ? 'object-cover' : 'object-contain'}`} />
              : <div className="grid justify-items-center gap-2 text-muted-foreground"><ImagePlus size={30} /><span className="text-xs">Image placeholder</span></div>}
          </div>
          <FormField label="Fit in POS" hint="Fit keeps the whole image visible. Fill crops the edges to fill the card.">
            {(id) => (
              <Select value={imageFit} onValueChange={(value) => {
                if (value === 'contain' || value === 'cover') setImageFit(value)
              }}>
                <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="contain">Fit entire image</SelectItem>
                  <SelectItem value="cover">Fill card (crop edges)</SelectItem>
                </SelectContent>
              </Select>
            )}
          </FormField>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleImageSelection} />
          <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>{imageFile ? 'Replace image' : 'Choose image'}</Button>
          {imagePreviewUrl && <Button type="button" variant="ghost" onClick={() => {
            setImageFile(null)
            setRemoveImage(true)
            if (fileInputRef.current) fileInputRef.current.value = ''
          }}>Remove image</Button>}
          {imageError && <p role="alert" className="text-sm text-destructive">{imageError}</p>}
          <p className="text-xs text-muted-foreground">Images are stored privately and served to signed-in staff.</p>
        </Card>
      </form>
      {cropSource && (
        <ProductImageCropDialog
          file={cropSource.file}
          imageUrl={cropSource.url}
          onCancel={() => setCropSource(null)}
          onComplete={(croppedFile) => {
            setImageFile(croppedFile)
            setImageFit('cover')
            setRemoveImage(false)
            setCropSource(null)
          }}
        />
      )}
    </>
  )
}
