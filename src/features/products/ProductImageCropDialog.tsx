import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui'

const CROP_WIDTH = 1200
const CROP_HEIGHT = 900
const CROP_ASPECT_RATIO = CROP_WIDTH / CROP_HEIGHT
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024

interface ImageDimensions {
  width: number
  height: number
}

interface CropCenter {
  x: number
  y: number
}

interface CropRect extends CropCenter, ImageDimensions {}

interface DragStart {
  pointerId: number
  clientX: number
  clientY: number
  centerX: number
  centerY: number
  displayWidth: number
  displayHeight: number
}

interface ProductImageCropDialogProps {
  file: File
  imageUrl: string
  onCancel: () => void
  onComplete: (croppedFile: File) => void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function getBaseCrop(dimensions: ImageDimensions): ImageDimensions {
  if (dimensions.width / dimensions.height > CROP_ASPECT_RATIO) {
    return { width: dimensions.height * CROP_ASPECT_RATIO, height: dimensions.height }
  }

  return { width: dimensions.width, height: dimensions.width / CROP_ASPECT_RATIO }
}

function getCropRect(dimensions: ImageDimensions, center: CropCenter, zoom: number): CropRect {
  const baseCrop = getBaseCrop(dimensions)
  const width = baseCrop.width / zoom
  const height = baseCrop.height / zoom

  return {
    x: clamp(center.x - width / 2, 0, dimensions.width - width),
    y: clamp(center.y - height / 2, 0, dimensions.height - height),
    width,
    height,
  }
}

function clampCenter(center: CropCenter, dimensions: ImageDimensions, zoom: number): CropCenter {
  const crop = getCropRect(dimensions, center, zoom)
  return {
    x: crop.x + crop.width / 2,
    y: crop.y + crop.height / 2,
  }
}

function getFileExtension(type: string) {
  if (type === 'image/jpeg') return 'jpg'
  if (type === 'image/webp') return 'webp'
  return 'png'
}

export default function ProductImageCropDialog({ file, imageUrl, onCancel, onComplete }: ProductImageCropDialogProps) {
  const [dimensions, setDimensions] = useState<ImageDimensions | null>(null)
  const [center, setCenter] = useState<CropCenter | null>(null)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState('')
  const [processing, setProcessing] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)
  const dragStart = useRef<DragStart | null>(null)

  const crop = useMemo(
    () => dimensions && center ? getCropRect(dimensions, center, zoom) : null,
    [center, dimensions, zoom],
  )

  function handleImageLoad() {
    const image = imageRef.current
    if (!image) return

    const nextDimensions = { width: image.naturalWidth, height: image.naturalHeight }
    setDimensions(nextDimensions)
    setCenter({ x: nextDimensions.width / 2, y: nextDimensions.height / 2 })
    setZoom(1)
    setError('')
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!dimensions || !center) return
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect()
    if (!bounds) return

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStart.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      centerX: center.x,
      centerY: center.y,
      displayWidth: bounds.width,
      displayHeight: bounds.height,
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current
    if (!start || start.pointerId !== event.pointerId || !dimensions || !crop) return

    setCenter(clampCenter({
      x: start.centerX + ((event.clientX - start.clientX) * dimensions.width) / start.displayWidth,
      y: start.centerY + ((event.clientY - start.clientY) * dimensions.height) / start.displayHeight,
    }, dimensions, zoom))
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    dragStart.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  function handleCropKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!dimensions || !center || !crop) return
    const step = Math.max(1, crop.width * 0.02)
    const moves: Record<string, CropCenter> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }
    const movement = moves[event.key]
    if (!movement) return

    event.preventDefault()
    setCenter(clampCenter({ x: center.x + movement.x, y: center.y + movement.y }, dimensions, zoom))
  }

  async function handleApplyCrop() {
    const image = imageRef.current
    if (!image || !crop) return

    const canvas = document.createElement('canvas')
    canvas.width = CROP_WIDTH
    canvas.height = CROP_HEIGHT
    const context = canvas.getContext('2d')
    if (!context) {
      setError('Your browser could not prepare the cropped image.')
      return
    }

    setProcessing(true)
    setError('')
    context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, CROP_WIDTH, CROP_HEIGHT)
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, file.type, 0.92)
    })
    setProcessing(false)

    if (!blob) {
      setError('Your browser could not create the cropped image. Please try another image.')
      return
    }
    if (blob.size > MAX_IMAGE_SIZE_BYTES) {
      setError('The cropped image is larger than 5 MB. Please use a smaller source image.')
      return
    }

    const extension = getFileExtension(blob.type)
    const baseName = file.name.replace(/\.[^.]+$/, '')
    onComplete(new File([blob], `${baseName}-cropped.${extension}`, {
      type: blob.type,
      lastModified: Date.now(),
    }))
  }

  const cropLeft = crop && dimensions ? (crop.x / dimensions.width) * 100 : 0
  const cropTop = crop && dimensions ? (crop.y / dimensions.height) * 100 : 0
  const cropWidth = crop && dimensions ? (crop.width / dimensions.width) * 100 : 0
  const cropHeight = crop && dimensions ? (crop.height / dimensions.height) * 100 : 0

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel() }}>
      <DialogContent className="max-w-2xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Crop product image</DialogTitle>
          <DialogDescription>Drag the crop frame to position the image. Use the slider to zoom.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] overflow-auto rounded-lg bg-muted/40 p-2">
          {imageUrl && (
            <div className="relative mx-auto w-fit max-w-full select-none">
              <img
                ref={imageRef}
                src={imageUrl}
                alt="Image to crop"
                draggable={false}
                onLoad={handleImageLoad}
                onError={() => setError('The selected image could not be opened. Please choose another image.')}
                className="block max-h-[50vh] max-w-full rounded-sm object-contain"
              />
              {crop && dimensions && (
                <>
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                    <div className="absolute inset-x-0 top-0 bg-black/45" style={{ height: `${cropTop}%` }} />
                    <div className="absolute left-0 bg-black/45" style={{ top: `${cropTop}%`, width: `${cropLeft}%`, height: `${cropHeight}%` }} />
                    <div className="absolute right-0 bg-black/45" style={{ top: `${cropTop}%`, width: `${100 - cropLeft - cropWidth}%`, height: `${cropHeight}%` }} />
                    <div className="absolute inset-x-0 bottom-0 bg-black/45" style={{ height: `${100 - cropTop - cropHeight}%` }} />
                  </div>
                  <div
                    role="group"
                    aria-label="Crop frame. Drag to reposition, or use the arrow keys."
                    tabIndex={0}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    onKeyDown={handleCropKeyDown}
                    className="absolute touch-none cursor-move border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    style={{ left: `${cropLeft}%`, top: `${cropTop}%`, width: `${cropWidth}%`, height: `${cropHeight}%` }}
                  />
                </>
              )}
            </div>
          )}
        </div>

        <label className="grid gap-2 text-sm font-medium">
          <span className="flex items-center justify-between">
            <span>Zoom</span>
            <span className="text-muted-foreground">{zoom.toFixed(1)}×</span>
          </span>
          <input
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            disabled={!dimensions}
            onChange={(event) => {
              const nextZoom = Number(event.currentTarget.value)
              setZoom(nextZoom)
              if (dimensions && center) setCenter(clampCenter(center, dimensions, nextZoom))
            }}
            aria-label="Image zoom"
            className="w-full accent-primary"
          />
        </label>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel} disabled={processing}>Cancel</Button>
          <Button type="button" onClick={handleApplyCrop} disabled={!crop || processing}>
            {processing ? 'Preparing crop…' : 'Use crop'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
