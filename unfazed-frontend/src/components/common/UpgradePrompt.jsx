import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from './Modal.jsx';
import Button from './Button.jsx';
import { formatPrice } from '../../utils/format.js';

const LABELS = { activeClients: 'Active clients', noteTemplates: 'Note templates', advancedAnalytics: 'Advanced analytics', analyticsHistory: 'Analytics history', leadDistribution: 'Client enquiries' };

/** Listens for "unfazed:upgrade" events (sent by the API client whenever the server says a plan limit was hit). */
export default function UpgradeHost() {
  const [info, setInfo] = useState(null);
  const navigate = useNavigate();
  useEffect(() => {
    const h = (e) => setInfo(e.detail || {});
    window.addEventListener('unfazed:upgrade', h);
    return () => window.removeEventListener('unfazed:upgrade', h);
  }, []);
  const close = () => setInfo(null);
  const plan = info?.requiredPlan;

  return (
    <Modal layer={80} open={Boolean(info)} onClose={close} title={LABELS[info?.feature] ? `${LABELS[info.feature]} - upgrade needed` : 'Upgrade your plan'}
      footer={<><Button variant="secondary" onClick={close}>Not now</Button><Button variant="accent" onClick={() => { close(); navigate('/dashboard/subscription'); }}>{plan ? `See ${plan.displayName} plan` : 'See plans'}</Button></>}>
      <div role="alert" className="space-y-3 text-sm">
        <p className="text-pine-900">{info?.message || 'This is not included in your current plan.'}</p>
        {info?.limit != null && info?.used != null && <p className="rounded-lg bg-mist-100 px-3 py-2 text-slate-soft">You are using <strong className="text-pine-900">{info.used}</strong> of <strong className="text-pine-900">{info.limit}</strong> on the {info.currentPlan} plan.</p>}
        {plan ? (
          <p className="text-slate-soft">The <strong className="text-pine-900">{plan.displayName}</strong> plan includes this, for {formatPrice(plan.monthlyPricePaise)} a month.</p>
        ) : (
          <p className="text-slate-soft">No available plan includes this right now.</p>
        )}
      </div>
    </Modal>
  );
}
