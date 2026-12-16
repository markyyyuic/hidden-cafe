import { Edit2, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import PageHeading from '@/components/shared/PageHeading'
import SectionTitle from '@/components/shared/SectionTitle'
import { useProductCatalog } from '@/features/products/useProductCatalog'
import { PRODUCT_CATEGORIES } from '@/types/coffee-shop'
import { formatPesoFromMinorUnits } from '@/utils/currency'
import { Badge, Button, Card, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'

export default function ProductsPage() {
  const { error, loading, products } = useProductCatalog()
  const [search, setSearch] = useState('')
  const filteredProducts = useMemo(() => products.filter((product) =>
    `${product.name} ${product.category}`.toLowerCase().includes(search.toLowerCase()),
  ), [products, search])

  return (
    <>
      <PageHeading
        title="Products & Menu"
        description="Manage the live menu, product options, availability, and prices."
        action={<Button asChild><Link to="/products/new"><Plus /> Add product</Link></Button>}
      />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {PRODUCT_CATEGORIES.map((category) => {
          const count = products.filter((product) => product.category === category).length
          return (
            <Card key={category} className="flex items-center justify-between p-4">
              <div><p className="text-sm font-semibold text-foreground">{category}</p><p className="mt-1 text-xs text-muted-foreground">{count} products</p></div>
              <Badge variant="brown">Category</Badge>
            </Card>
          )
        })}
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <SectionTitle title="Menu items" detail={`${products.length} saved products`} />
          <label className="relative w-full sm:max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search products" aria-label="Search products" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
          </label>
        </div>
        {loading ? (
          <div role="status" className="grid min-h-44 place-items-center border-t border-border px-5 text-sm text-muted-foreground">Loading saved products…</div>
        ) : filteredProducts.length === 0 ? (
          <div className="grid min-h-44 place-items-center border-t border-border px-5 text-center">
            <div>
              <p className="text-sm font-medium text-foreground">{search ? 'No matching products' : 'No products added yet'}</p>
              <p className="mt-1 text-xs text-muted-foreground">{search ? 'Try another search.' : 'Add a product to configure its category, options, prices, and image.'}</p>
            </div>
          </div>
        ) : (
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-5 py-3">Product</TableHead><TableHead className="px-5 py-3">Category</TableHead><TableHead className="px-5 py-3">Price</TableHead><TableHead className="px-5 py-3">Status</TableHead><TableHead className="px-5 py-3 text-right">Action</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.map((product) => {
                  const minPrice = Math.min(...product.variants.map((variant) => variant.priceMinorUnits))
                  return (
                    <TableRow key={product.id}>
                      <TableCell className="px-5 py-3.5 font-semibold">{product.name}</TableCell>
                      <TableCell className="px-5 py-3.5">{product.category}</TableCell>
                      <TableCell className="px-5 py-3.5 font-medium">
                        {product.optionGroups.length > 0 ? 'From ' : ''}{formatPesoFromMinorUnits(minPrice)}
                      </TableCell>
                      <TableCell className="px-5 py-3.5">
                        <Badge variant={product.status === 'archived' ? 'secondary' : product.available ? 'success' : 'warning'}>
                          {product.status === 'archived' ? 'Archived' : product.available ? 'Available' : 'Unavailable'}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-5 py-3.5 text-right">
                        <Link to={`/products/${product.id}/edit`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                          <Edit2 size={13} /> Edit
                        </Link>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}
