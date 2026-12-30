import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Power, TicketPercent, Trash2 } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { getErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatPrice } from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal from '../../components/Modal';
import useDocumentTitle from '../../hooks/useDocumentTitle';

function toDateTimeLocal(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultExpiry() {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  date.setHours(23, 59, 0, 0);
  return toDateTimeLocal(date);
}

function discountLabel(coupon) {
  if (coupon.discount_type === 'percentage') {
    return `${Number(coupon.discount_value)}%${coupon.max_discount ? ` · max ${formatPrice(coupon.max_discount)}` : ''}`;
  }
  return formatPrice(coupon.discount_value);
}

function couponStatus(coupon) {
  if (coupon.is_expired) return { label: 'Expired', className: 'stock-pill-out' };
  if (!coupon.is_active) return { label: 'Inactive', className: 'stock-pill-muted' };
  if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
    return { label: 'Used up', className: 'stock-pill-low' };
  }
  return { label: 'Active', className: 'stock-pill-ok' };
}

const EMPTY_FORM = {
  code: '',
  description: '',
  discount_type: 'percentage',
  discount_value: '',
  min_order_amount: '0',
  max_discount: '',
  expires_at: '',
  usage_limit: '',
  is_active: true,
};

export default function AdminCoupons() {
  useDocumentTitle('Coupons');
  const toast = useToast();

  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminService.getCoupons();
      setCoupons(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load coupons. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, expires_at: defaultExpiry() });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (coupon) => {
    setEditing(coupon);
    setForm({
      code: coupon.code,
      description: coupon.description || '',
      discount_type: coupon.discount_type,
      discount_value: String(coupon.discount_value),
      min_order_amount: String(coupon.min_order_amount),
      max_discount: coupon.max_discount !== null && coupon.max_discount !== undefined ? String(coupon.max_discount) : '',
      expires_at: toDateTimeLocal(coupon.expires_at),
      usage_limit: coupon.usage_limit !== null && coupon.usage_limit !== undefined ? String(coupon.usage_limit) : '',
      is_active: coupon.is_active,
    });
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
    setFormError('');
  };

  const updateField = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');

    const code = form.code.trim().toUpperCase();
    const value = Number(form.discount_value);
    const minOrder = Number(form.min_order_amount);
    const maxDiscount = form.max_discount === '' ? null : Number(form.max_discount);
    const usageLimit = form.usage_limit === '' ? null : Number(form.usage_limit);
    const expiryDate = new Date(form.expires_at);

    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
      setFormError('Coupon code must be 3-30 characters using letters, numbers, hyphens or underscores.');
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setFormError('Enter a discount value greater than 0.');
      return;
    }
    if (form.discount_type === 'percentage' && value > 100) {
      setFormError('Percentage discount cannot be more than 100.');
      return;
    }
    if (!Number.isFinite(minOrder) || minOrder < 0) {
      setFormError('Minimum order amount must be 0 or more.');
      return;
    }
    if (form.discount_type === 'percentage' && maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) {
      setFormError('Maximum discount must be greater than 0, or leave it blank.');
      return;
    }
    if (usageLimit !== null && (!Number.isInteger(usageLimit) || usageLimit <= 0)) {
      setFormError('Usage limit must be a whole number greater than 0, or leave it blank for unlimited use.');
      return;
    }
    if (Number.isNaN(expiryDate.getTime())) {
      setFormError('Choose an expiry date and time.');
      return;
    }
    if (expiryDate.getTime() <= Date.now()) {
      setFormError('Expiry date must be in the future. Pick a new date before saving.');
      return;
    }

    const payload = {
      code,
      description: form.description.trim() || null,
      discount_type: form.discount_type,
      discount_value: value,
      min_order_amount: minOrder,
      max_discount: form.discount_type === 'percentage' ? maxDiscount : null,
      expires_at: expiryDate.toISOString(),
      usage_limit: usageLimit,
      is_active: Boolean(form.is_active),
    };

    setSaving(true);
    try {
      if (editing) {
        await adminService.updateCoupon(editing.id, payload);
        toast.success(`Coupon ${code} updated.`);
      } else {
        await adminService.createCoupon(payload);
        toast.success(`Coupon ${code} created.`);
      }
      setModalOpen(false);
      setEditing(null);
      await loadCoupons();
    } catch (err) {
      const message = getErrorMessage(err, 'Could not save the coupon. Please try again.');
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (coupon) => {
    setBusyId(coupon.id);
    try {
      await adminService.updateCoupon(coupon.id, { is_active: !coupon.is_active });
      toast.success(`Coupon ${coupon.code} ${coupon.is_active ? 'deactivated' : 'activated'}.`);
      await loadCoupons();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update this coupon.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (coupon) => {
    if (!window.confirm(`Delete coupon ${coupon.code}? Existing orders keep their saved coupon code.`)) return;
    setBusyId(coupon.id);
    try {
      await adminService.deleteCoupon(coupon.id);
      toast.success(`Coupon ${coupon.code} deleted.`);
      await loadCoupons();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete this coupon.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-page">
      <div className="admin-page-intro">
        <div>
          <h2>Coupons &amp; discounts</h2>
          <p>Create promo codes, limit how much they save and track how often customers use them.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAdd}>
          <Plus size={18} aria-hidden="true" /> Create coupon
        </button>
      </div>

      {error ? (
        <div className="alert alert-error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadCoupons}>
            Try again
          </button>
        </div>
      ) : null}

      <div className="admin-card">
        {loading && !coupons.length && !error ? (
          <Loader label="Loading coupons…" />
        ) : !loading && !error && coupons.length === 0 ? (
          <EmptyState
            icon={TicketPercent}
            title="No coupons yet"
            text="Create a promo code to offer percentage or fixed discounts at checkout."
            actionLabel="Create coupon"
            onAction={openAdd}
          />
        ) : (
          <div className={`table-wrap ${loading ? 'is-refreshing' : ''}`}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Coupon</th>
                  <th>Discount</th>
                  <th>Minimum order</th>
                  <th>Expires</th>
                  <th>Usage</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((coupon) => {
                  const status = couponStatus(coupon);
                  const busy = busyId === coupon.id;
                  return (
                    <tr key={coupon.id}>
                      <td>
                        <span className="coupon-code">{coupon.code}</span>
                        <span className="cell-sub">{coupon.description || 'No description'}</span>
                      </td>
                      <td className="cell-strong">{discountLabel(coupon)}</td>
                      <td>{formatPrice(coupon.min_order_amount)}</td>
                      <td>{formatDate(coupon.expires_at)}</td>
                      <td>
                        {coupon.used_count}
                        <span className="cell-sub">{coupon.usage_limit !== null ? `of ${coupon.usage_limit} allowed` : 'unlimited'}</span>
                      </td>
                      <td>
                        <span className={`stock-pill ${status.className}`}>{status.label}</span>
                      </td>
                      <td>
                        <div className="row-actions row-actions-wide">
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => openEdit(coupon)}>
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </button>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleActive(coupon)} disabled={busy}>
                            <Power size={14} aria-hidden="true" /> {coupon.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            onClick={() => handleDelete(coupon)}
                            disabled={busy}
                            aria-label={`Delete coupon ${coupon.code}`}
                            title="Delete coupon"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? `Edit coupon ${editing.code}` : 'Create coupon'}
        subtitle={editing ? 'Update discount rules, expiry, usage limit or active status.' : 'Set up a new promo code for checkout.'}
        size="lg"
      >
        <form className="modal-form" onSubmit={handleSubmit}>
          {formError ? (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="form-grid">
            <label className="form-field">
              <span>Coupon code</span>
              <input
                type="text"
                value={form.code}
                onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
                placeholder="e.g. SPRING25"
                required
                minLength={3}
                maxLength={30}
              />
              <small className="form-hint">3-30 letters, numbers, hyphens or underscores. Customers enter it at checkout.</small>
            </label>

            <label className="form-field">
              <span>Discount type</span>
              <select value={form.discount_type} onChange={updateField('discount_type')}>
                <option value="percentage">Percentage off</option>
                <option value="fixed">Fixed amount off</option>
              </select>
            </label>

            <label className="form-field">
              <span>{form.discount_type === 'percentage' ? 'Discount percentage (%)' : 'Discount amount (USD)'}</span>
              <input
                type="number"
                min="0.01"
                max={form.discount_type === 'percentage' ? 100 : undefined}
                step="0.01"
                value={form.discount_value}
                onChange={updateField('discount_value')}
                placeholder={form.discount_type === 'percentage' ? 'e.g. 15' : 'e.g. 10'}
                required
              />
            </label>

            <label className="form-field">
              <span>Maximum discount (USD) <em>(percentage only)</em></span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={form.max_discount}
                onChange={updateField('max_discount')}
                placeholder={form.discount_type === 'percentage' ? 'Optional cap, e.g. 30' : 'Not used for fixed coupons'}
                disabled={form.discount_type !== 'percentage'}
              />
            </label>

            <label className="form-field">
              <span>Minimum order amount (USD)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.min_order_amount}
                onChange={updateField('min_order_amount')}
                required
              />
              <small className="form-hint">Use 0 for no minimum spend.</small>
            </label>

            <label className="form-field">
              <span>Expires at</span>
              <input
                type="datetime-local"
                value={form.expires_at}
                onChange={updateField('expires_at')}
                required
              />
              <small className="form-hint">Must be in the future. Expired coupons are rejected at checkout.</small>
            </label>

            <label className="form-field">
              <span>Usage limit <em>(optional)</em></span>
              <input
                type="number"
                min="1"
                step="1"
                value={form.usage_limit}
                onChange={updateField('usage_limit')}
                placeholder="Leave blank for unlimited"
              />
              <small className="form-hint">Total number of orders that can use this coupon.</small>
            </label>

            <div className="form-field">
              <span>Availability</span>
              <label className="filter-check coupon-active-check">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))}
                />
                <span>Coupon is active and can be used at checkout</span>
              </label>
            </div>

            <label className="form-field form-field-full">
              <span>Description <em>(optional)</em></span>
              <input
                type="text"
                value={form.description}
                onChange={updateField('description')}
                maxLength={255}
                placeholder="Shown to administrators in the coupon list"
              />
            </label>
          </div>

          <div className="modal-form-actions">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create coupon'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
