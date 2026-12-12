import { useState, useEffect } from "react"
import { Wallet } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@food/components/ui/dialog"
import { Button } from "@food/components/ui/button"

/**
 * Admin refund: an amount (full or partial) and a reason. The server is the
 * authority on how much is left (it caps at paid minus already refunded and
 * refuses a second refund racing this one); the cap here only saves a round trip.
 */
export default function RefundModal({ isOpen, onOpenChange, order, onConfirm, isProcessing }) {
  const [refundAmount, setRefundAmount] = useState("")
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")

  const maxAmount = Math.max(0, (Number(order?.totalAmount) || 0) - (Number(order?.refundedSoFar) || 0))
  const method = String(order?.payment?.method || "").toLowerCase()
  const isWallet = order?.paymentType === "Wallet" || method === "wallet"
  const isCash = method === "cash"

  // Default to everything still refundable when the dialog opens
  useEffect(() => {
    if (order && isOpen) {
      setRefundAmount(maxAmount.toFixed(2))
      setReason("")
      setError("")
    }
  }, [order, isOpen, maxAmount])

  const handleAmountChange = (e) => {
    const value = e.target.value
    // Allow only numbers and decimal point
    if (value === "" || /^\d*\.?\d*$/.test(value)) {
      setRefundAmount(value)
      setError("")
    }
  }

  const handleConfirm = () => {
    const amount = parseFloat(refundAmount)
    if (!refundAmount || isNaN(amount) || amount <= 0) {
      setError("Enter a refund amount above zero")
      return
    }
    if (amount > maxAmount + 0.001) {
      setError(`Refund cannot be more than ₹${maxAmount.toFixed(2)}`)
      return
    }
    if (reason.trim().length < 4) {
      setError("Give a reason for the refund (at least 4 characters)")
      return
    }
    onConfirm(amount, reason.trim())
  }

  const handleClose = () => {
    if (!isProcessing) {
      setRefundAmount("")
      setReason("")
      setError("")
      onOpenChange(false)
    }
  }

  if (!order) return null

  const destination = isWallet
    ? "The amount is credited to the customer's wallet."
    : isCash
      ? "This order was paid in cash, so the amount is credited to the customer's wallet."
      : "The amount is refunded to the customer's original payment method through Razorpay (5-7 working days)."

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Wallet className="w-5 h-5 text-purple-600" />
            Refund order
          </DialogTitle>
          <DialogDescription className="text-slate-600">
            Order ID: <span className="font-semibold">{order.orderId}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">
              Refund Amount (₹)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-medium">
                ₹
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={refundAmount}
                onChange={handleAmountChange}
                placeholder="0.00"
                disabled={isProcessing}
                className={`w-full pl-8 pr-4 py-2.5 border-2 rounded-lg focus:outline-none focus:ring-2 transition-colors ${
                  error
                    ? "border-red-300 focus:border-red-500 focus:ring-red-200"
                    : "border-slate-300 focus:border-purple-500 focus:ring-purple-200"
                } ${isProcessing ? "bg-slate-100 cursor-not-allowed" : "bg-white"}`}
              />
            </div>
            <p className="text-xs text-slate-500">
              Refundable now: ₹{maxAmount.toFixed(2)}
              {Number(order.refundedSoFar) > 0 ? ` (₹${Number(order.refundedSoFar).toFixed(2)} already refunded)` : ""}
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700">Reason</label>
            <textarea
              value={reason}
              onChange={(e) => { setReason(e.target.value); setError("") }}
              rows={2}
              maxLength={300}
              disabled={isProcessing}
              placeholder="e.g. items missing from the order"
              className="w-full px-3 py-2 border-2 border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:border-purple-500 focus:ring-purple-200"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}

          <div className="bg-purple-50 border border-purple-200 rounded-lg p-3">
            <p className="text-sm text-purple-800">
              <span className="font-semibold">Note:</span> {destination}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isProcessing}
            className="px-4 py-2"
          >
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isProcessing || !refundAmount || parseFloat(refundAmount) <= 0}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white"
          >
            {isProcessing ? "Processing..." : "Refund"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
