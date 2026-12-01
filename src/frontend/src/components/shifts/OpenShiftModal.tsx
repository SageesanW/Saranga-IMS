'use client';

import React, { useState, useEffect } from 'react';
import { shiftApi, CashDrawer, Shift, ShiftOpeningDefaults } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

interface OpenShiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  branchId: string | null;
  initialDrawerId?: string;
  onSuccess: (openedShift: Shift) => void;
}

export const OpenShiftModal: React.FC<OpenShiftModalProps> = ({
  isOpen,
  onClose,
  branchId,
  initialDrawerId,
  onSuccess,
}) => {
  const [drawers, setDrawers] = useState<CashDrawer[]>([]);
  const [selectedDrawerId, setSelectedDrawerId] = useState<string>('');
  const [openingDefaults, setOpeningDefaults] = useState<ShiftOpeningDefaults | null>(null);
  const [loadingDrawers, setLoadingDrawers] = useState(false);
  const [loadingDefaults, setLoadingDefaults] = useState(false);
  const [openingFloat, setOpeningFloat] = useState<string>('');
  const [openingDifferenceReason, setOpeningDifferenceReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDefaultsForDrawer = async (drawerId: string) => {
    setSelectedDrawerId(drawerId);
    setError(null);
    if (!drawerId) {
      setOpeningDefaults(null);
      setOpeningFloat('');
      return;
    }

    try {
      setLoadingDefaults(true);
      const defaults = await shiftApi.getOpeningDefaults(drawerId);
      setOpeningDefaults(defaults);
      setOpeningFloat(defaults.systemExpectedOpeningBalance.toFixed(2));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch opening float defaults.');
    } finally {
      setLoadingDefaults(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !branchId) return;
    setError(null);
    setOpeningDifferenceReason('');
    setLoadingDrawers(true);

    shiftApi
      .getCashDrawers(branchId)
      .then((list) => {
        setDrawers(list);
        const preferred = initialDrawerId
          ? list.find((d) => d.id === initialDrawerId && !d.hasActiveShift && d.isActive)
          : undefined;
        const firstAvail = preferred || list.find((d) => !d.hasActiveShift && d.isActive);
        if (firstAvail) {
          loadDefaultsForDrawer(firstAvail.id);
        } else {
          setSelectedDrawerId('');
          setOpeningDefaults(null);
          setOpeningFloat('');
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load cash drawers.');
      })
      .finally(() => setLoadingDrawers(false));
  }, [isOpen, branchId]);

  const openFloatNum = parseFloat(openingFloat) || 0;
  const sysExpectedFloat = openingDefaults?.systemExpectedOpeningBalance ?? 0;
  const openDiscrepancy = Math.round((openFloatNum - sysExpectedFloat) * 100) / 100;

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    setOpeningDifferenceReason('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchId || !selectedDrawerId) {
      setError('Please select an active cash drawer.');
      return;
    }

    const floatNum = parseFloat(openingFloat);
    if (isNaN(floatNum) || floatNum < 0) {
      setError('Please enter a valid non-negative opening cash amount.');
      return;
    }

    if (openDiscrepancy !== 0 && !openingDifferenceReason.trim()) {
      setError(
        `An explanation reason is mandatory for the opening balance difference of Rs. ${Math.abs(openDiscrepancy).toFixed(2)}.`
      );
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const opened = await shiftApi.openShift({
        branchId,
        cashDrawerId: selectedDrawerId,
        openingBalance: floatNum,
        openingDifferenceReason: openDiscrepancy !== 0 ? openingDifferenceReason.trim() : undefined,
      });
      onSuccess(opened);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to open shift.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Open Cashier Shift"
      description="Select a cash drawer and confirm the physical opening float."
      maxWidth="md"
      footer={
        <>
          <Button type="button" variant="ghost" size="sm" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="open-shift-form"
            variant="primary"
            size="md"
            isLoading={submitting}
            disabled={!selectedDrawerId || loadingDrawers}
            leftIcon={<CheckCircle2 className="w-4 h-4" />}
          >
            Confirm & Open Shift
          </Button>
        </>
      }
    >
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form id="open-shift-form" onSubmit={handleSubmit} className="space-y-4">
        <Select
          label="Cash Drawer"
          requiredIndicator
          required
          disabled={loadingDrawers}
          value={selectedDrawerId}
          onChange={(e) => loadDefaultsForDrawer(e.target.value)}
          options={[
            { value: '', label: loadingDrawers ? 'Loading drawers...' : '-- Select Cash Drawer --' },
            ...drawers.map((d) => ({
              value: d.id,
              label: `${d.drawerCode} - ${d.name} ${
                !d.isActive ? '(Disabled)' : d.hasActiveShift ? '(In Use)' : '(Available)'
              }`,
              disabled: d.hasActiveShift || !d.isActive,
            })),
          ]}
        />

        {loadingDefaults ? (
          <div className="p-3 bg-[#F8F7F4] rounded-lg text-xs text-[#69736E] text-center animate-pulse">
            Loading previous shift closing balance...
          </div>
        ) : (
          openingDefaults && (
            <div className="p-3.5 bg-[#F8F7F4] border border-[#E2E6E3] rounded-lg space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#202824]">System Expected Opening Float</span>
                <span className="text-sm font-bold text-[#123B32] font-mono tabular-nums">
                  Rs. {(openingDefaults.systemExpectedOpeningBalance ?? 0).toLocaleString('en-LK', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <p className="text-[11px] text-[#69736E]">
                {openingDefaults.previousShiftNumber
                  ? `Carried forward from shift #${openingDefaults.previousShiftNumber}.`
                  : 'First shift on this drawer (default Rs. 0.00).'}
              </p>
            </div>
          )
        )}

        <Input
          label="Physical Counted Opening Cash"
          unit="Rs."
          requiredIndicator
          required
          type="number"
          step="0.01"
          min="0"
          value={openingFloat}
          onChange={(e) => setOpeningFloat(e.target.value)}
          placeholder="0.00"
        />

        {openDiscrepancy !== 0 && selectedDrawerId && (
          <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-amber-900">
              <span>Opening Difference</span>
              <span className="font-mono tabular-nums">
                {openDiscrepancy > 0 ? '+' : ''}Rs. {openDiscrepancy.toLocaleString('en-LK', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <Textarea
              label="Mandatory Discrepancy Reason"
              requiredIndicator
              required
              rows={2}
              value={openingDifferenceReason}
              onChange={(e) => setOpeningDifferenceReason(e.target.value)}
              placeholder="Explain why opening cash differs from previous closing balance"
            />
          </div>
        )}
      </form>
    </Modal>
  );
};
