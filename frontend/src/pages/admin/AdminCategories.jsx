import { useCallback, useEffect, useState } from 'react';
import { FolderTree, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { catalogService } from '../../services/catalogService';
import { getErrorMessage, resolveImageUrl } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/format';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal from '../../components/Modal';
import useDocumentTitle from '../../hooks/useDocumentTitle';

const EMPTY_FORM = { name: '', description: '', image_url: '' };

export default function AdminCategories() {
  useDocumentTitle('Manage categories');
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await catalogService.getCategories();
      setCategories(data);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load categories. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (category) => {
    setEditing(category);
    setForm({
      name: category.name,
      description: category.description || '',
      image_url: category.image_url || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving || uploading) return;
    setModalOpen(false);
    setEditing(null);
    setFormError('');
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Image is too large. Maximum size is 5 MB.');
      return;
    }
    setUploading(true);
    setFormError('');
    try {
      const data = await adminService.uploadImage(file);
      setForm((current) => ({ ...current, image_url: data.image_url }));
      toast.success('Category image uploaded.');
    } catch (err) {
      const message = getErrorMessage(err, 'Could not upload the image.');
      setFormError(message);
      toast.error(message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (form.name.trim().length < 2) {
      setFormError('Category name must be at least 2 characters.');
      return;
    }
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      image_url: form.image_url.trim() || null,
    };
    setSaving(true);
    try {
      if (editing) {
        await adminService.updateCategory(editing.id, payload);
        toast.success(`Category “${payload.name}” updated.`);
      } else {
        await adminService.createCategory(payload);
        toast.success(`Category “${payload.name}” created.`);
      }
      setModalOpen(false);
      setEditing(null);
      await loadCategories();
    } catch (err) {
      const message = getErrorMessage(err, 'Could not save the category. Please try again.');
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (category) => {
    if (!window.confirm(`Delete category “${category.name}”? This cannot be undone.`)) return;
    setDeletingId(category.id);
    try {
      await adminService.deleteCategory(category.id);
      toast.success(`Category “${category.name}” deleted.`);
      await loadCategories();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete this category.'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="admin-page">
      <div className="admin-page-intro">
        <div>
          <h2>Categories</h2>
          <p>Organise products into collections. A category can only be deleted when it has no products.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAdd}>
          <Plus size={18} aria-hidden="true" /> Add category
        </button>
      </div>

      {error ? (
        <div className="alert alert-error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm btn-outline" onClick={loadCategories}>
            Try again
          </button>
        </div>
      ) : null}

      {loading && !categories.length && !error ? (
        <Loader label="Loading categories…" />
      ) : !loading && !error && categories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No categories yet"
          text="Add your first category so products can be grouped in the store."
          actionLabel="Add category"
          onAction={openAdd}
        />
      ) : (
        <div className="category-admin-grid">
          {categories.map((category) => (
            <article key={category.id} className="admin-category-card">
              <div className="admin-category-media">
                {category.image_url ? (
                  <img src={resolveImageUrl(category.image_url)} alt="" />
                ) : (
                  <FolderTree size={30} aria-hidden="true" />
                )}
                <span className="admin-category-count">{category.product_count} products</span>
              </div>
              <div className="admin-category-body">
                <h3>{category.name}</h3>
                <span className="cell-sub">/{category.slug} · added {formatDate(category.created_at)}</span>
                <p>{category.description || 'No description added.'}</p>
                <div className="admin-category-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => openEdit(category)}>
                    <Pencil size={15} aria-hidden="true" /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm text-danger"
                    onClick={() => handleDelete(category)}
                    disabled={deletingId === category.id}
                  >
                    <Trash2 size={15} aria-hidden="true" /> {deletingId === category.id ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? 'Edit category' : 'Add category'}
        subtitle={editing ? `Update “${editing.name}”` : 'Create a new collection for your products'}
      >
        <form className="modal-form" onSubmit={handleSubmit}>
          {formError ? (
            <div className="alert alert-error" role="alert">
              {formError}
            </div>
          ) : null}

          <label className="form-field">
            <span>Category name</span>
            <input
              type="text"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="e.g. Sports & Outdoors"
              required
              minLength={2}
              maxLength={80}
            />
            <small className="form-hint">The URL slug is created automatically.</small>
          </label>

          <label className="form-field">
            <span>Description <em>(optional)</em></span>
            <textarea
              rows={3}
              value={form.description}
              onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
              placeholder="A short line shown on the categories page"
              maxLength={1000}
            />
          </label>

          <div className="form-field">
            <span>Category image <em>(optional)</em></span>
            <div className="image-upload-row">
              <div className="image-preview image-preview-sm">
                {form.image_url ? (
                  <img src={resolveImageUrl(form.image_url)} alt="Category preview" />
                ) : (
                  <span>No image</span>
                )}
              </div>
              <div className="image-upload-controls">
                <label className={`btn btn-outline btn-sm upload-btn ${uploading ? 'disabled' : ''}`}>
                  <Upload size={15} aria-hidden="true" /> {uploading ? 'Uploading…' : 'Upload image'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleImageUpload}
                    disabled={uploading}
                  />
                </label>
                <input
                  type="text"
                  value={form.image_url}
                  onChange={(event) => setForm((current) => ({ ...current, image_url: event.target.value }))}
                  placeholder="or paste an image URL / static path"
                  maxLength={500}
                />
                <small className="form-hint">JPEG, PNG, WebP or GIF. Maximum 5 MB.</small>
              </div>
            </div>
          </div>

          <div className="modal-form-actions">
            <button type="button" className="btn btn-outline" onClick={closeModal} disabled={saving || uploading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
