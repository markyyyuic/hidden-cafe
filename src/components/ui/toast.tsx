import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Toast as ToastPrimitive } from 'radix-ui'
import { X } from 'lucide-react'
import { ToastContext, type ToastContextValue, type ToastMessage, type ToastVariant } from './use-toast'

const variantClasses: Record<ToastVariant, string> = {
  success: 'border-green-700/30 bg-green-50 text-green-950 dark:border-green-500/40 dark:bg-green-950/35 dark:text-green-100',
  error: 'border-red-700/30 bg-red-50 text-red-950 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100',
  info: 'border-orange-700/30 bg-orange-50 text-orange-950 dark:border-orange-500/40 dark:bg-orange-950/35 dark:text-orange-100',
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const nextId = useRef(0)

  const addToast = useCallback((variant: ToastVariant, title: string, description?: string) => {
    const id = ++nextId.current
    setToasts((current) => [...current, { id, title, description, variant }].slice(-4))
  }, [])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const value = useMemo<ToastContextValue>(() => ({
    success: (title, description) => addToast('success', title, description),
    error: (title, description) => addToast('error', title, description),
    info: (title, description) => addToast('info', title, description),
  }), [addToast])

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="right">
        {children}
        {toasts.map((toast) => (
          <ToastPrimitive.Root
            key={toast.id}
            className={`pointer-events-auto relative grid gap-1 rounded-xl border p-4 pr-10 shadow-lg outline-none transition-all data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-4 ${variantClasses[toast.variant]}`}
            duration={toast.variant === 'error' ? 7000 : 4500}
            onOpenChange={(open) => { if (!open) dismiss(toast.id) }}
          >
            <ToastPrimitive.Title className="text-sm font-semibold">{toast.title}</ToastPrimitive.Title>
            {toast.description && (
              <ToastPrimitive.Description className="text-sm opacity-80">
                {toast.description}
              </ToastPrimitive.Description>
            )}
            <ToastPrimitive.Close
              aria-label="Dismiss notification"
              className="absolute right-3 top-3 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X size={15} aria-hidden="true" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed right-0 top-0 z-[100] flex max-h-screen w-full flex-col gap-2 p-4 sm:w-[380px]" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  )
}
