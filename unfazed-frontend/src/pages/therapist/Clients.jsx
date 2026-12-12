import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import api from '../../api/axiosInstance.js';
import ClientTable from '../../components/crm/ClientTable.jsx';
import ClientCard from '../../components/crm/ClientCard.jsx';
import Modal from '../../components/common/Modal.jsx';
import Button from '../../components/common/Button.jsx';
import Field from '../../components/common/Field.jsx';
import Alert from '../../components/common/Alert.jsx';
import CopyField from '../../components/common/CopyField.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { PageLoader } from '../../components/common/Loader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { splitList } from '../../utils/format.js';
import useEntitlement from '../../hooks/useEntitlement.js';

const sel = 'rounded-lg border border-mist-200 bg-white px-3 py-2.5 text-sm';

function AddClientModal({ open, onClose, onCreated }) {
  const { therapist } = useAuth();
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);

  const close = () => { reset(); setError(''); setCreated(null); onClose(); };
  const onSubmit = async (v) => {
    setError('');
    try {
      const r = await api.post('/clients', { name: v.name, email: v.email, phone: v.phone, tags: splitList(v.tags) });
      setCreated(r.data); onCreated();
    } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };

  return (
    <Modal open={open} onClose={close} title={created ? 'Client added' : 'Add a client'}>
      {created ? (
        <div className="space-y-4">
          <Alert type="success">{created.client.name} was added.</Alert>
          <p className="text-sm text-slate-soft">Send this private link so they can complete their intake form and consent before the first session. It is shown only once.</p>
          <CopyField label="Intake link" value={`${window.location.origin}/${therapist.slug}/intake/${created.intakeToken}`} />
          <div className="flex justify-end"><Button onClick={close}>Done</Button></div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Alert type="error">{error}</Alert>
          <Field label="Full name" error={errors.name?.message} {...register('name', { required: 'Enter the client name', minLength: { value: 2, message: 'Name is too short' } })} />
          <Field label="Email" type="email" error={errors.email?.message} {...register('email', { required: 'Enter an email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
          <Field label="Phone (optional)" type="tel" {...register('phone')} />
          <Field label="Tags (optional)" hint="Separate with commas, e.g. anxiety, couples" {...register('tags')} />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={close}>Cancel</Button><Button type="submit" loading={isSubmitting}>Add client</Button></div>
        </form>
      )}
    </Modal>
  );
}

export default function Clients() {
  const [clients, setClients] = useState(null);
  const [tags, setTags] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState('name');
  const [order, setOrder] = useState('asc');
  const [adding, setAdding] = useState(false);
  const allowance = useEntitlement('activeClients');

  useEffect(() => { const t = setTimeout(() => setDebounced(search), 300); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async () => {
    try {
      const r = await api.get('/clients', { params: { search: debounced || undefined, status: status || undefined, tag: tag || undefined, sort, order } });
      setClients(r.data.clients); setTags(r.data.tags); setError('');
    } catch (e) { setError(e.userMessage); }
  }, [debounced, status, tag, sort, order]);
  useEffect(() => { load(); }, [load]);

  const onSort = (id) => {
    if (id === sort) setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else { setSort(id); setOrder(id === 'name' || id === 'nextSession' ? 'asc' : 'desc'); }
  };
  const filtered = Boolean(debounced || status || tag);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="font-display text-3xl font-bold text-pine-900">Clients</h1><p className="mt-1 text-slate-soft">Everyone you work with, in one place.{allowance.limit !== null && allowance.used !== null && <> <span className="font-semibold text-pine-900">{allowance.used} of {allowance.limit}</span> active clients used.</>}</p></div>
        <Button onClick={() => setAdding(true)}>Add client</Button>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <input type="search" aria-label="Search clients" placeholder="Search name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} className={`${sel} min-w-[220px] flex-1`} />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className={sel}>
          <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
        <select aria-label="Filter by tag" value={tag} onChange={(e) => setTag(e.target.value)} className={sel}>
          <option value="">All tags</option>{tags.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Sort clients" value={sort} onChange={(e) => onSort(e.target.value)} className={`${sel} md:hidden`}>
          <option value="name">Sort: Name</option><option value="lastSession">Sort: Last session</option><option value="nextSession">Sort: Next session</option><option value="createdAt">Sort: Newest</option>
        </select>
      </div>

      <div className="mt-6 space-y-3">
        <Alert type="error">{error}</Alert>
        {!clients && !error && <PageLoader />}
        {clients && clients.length === 0 && (
          filtered ? <EmptyState title="No clients match">Try a different search or clear the filters.</EmptyState>
            : <EmptyState title="No clients yet" action={<Button onClick={() => setAdding(true)}>Add your first client</Button>}>Clients appear here automatically when someone books through your page, or you can add them yourself.</EmptyState>
        )}
        {clients && clients.length > 0 && (
          <>
            <ClientTable clients={clients} sort={sort} order={order} onSort={onSort} />
            <div className="space-y-3 md:hidden">{clients.map((c) => <ClientCard key={c.id} client={c} />)}</div>
            <p className="text-xs text-slate-soft">{clients.length} client{clients.length === 1 ? '' : 's'}</p>
          </>
        )}
      </div>
      <AddClientModal open={adding} onClose={() => setAdding(false)} onCreated={() => { load(); allowance.refresh(); }} />
    </div>
  );
}
