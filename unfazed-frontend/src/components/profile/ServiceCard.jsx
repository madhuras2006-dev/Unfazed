import { formatPrice } from '../../utils/format.js';
import Button from '../common/Button.jsx';

export default function ServiceCard({ service, slug }) {
  return (
    <article className="flex flex-col justify-between rounded-2xl border border-mist-200 bg-white p-5">
      <div>
        <h3 className="font-display text-lg font-bold text-pine-900">{service.name}</h3>
        {service.description && <p className="mt-2 text-sm text-slate-soft">{service.description}</p>}
      </div>
      <div className="mt-5 flex items-baseline justify-between border-t border-mist-100 pt-4">
        <span className="text-sm text-slate-soft">{service.durationMinutes} minutes</span>
        <span className="font-display text-xl font-bold text-pine-900">{formatPrice(service.pricePaise)}</span>
      </div>
      {slug && <Button to={`/${slug}/book?service=${service.id}`} variant="accent" className="mt-4">Book this session</Button>}
    </article>
  );
}
