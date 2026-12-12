import { useState } from 'react';
import { useForm } from 'react-hook-form';
import api from '../../api/axiosInstance.js';
import Field from '../common/Field.jsx';
import Button from '../common/Button.jsx';
import Alert from '../common/Alert.jsx';

/** "Get in touch" on a therapist's page. Creates an enquiry the therapist sees in Enquiries. */
export default function ContactForm({ slug, name }) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const onSubmit = async (v) => {
    setError('');
    try { const r = await api.post(`/leads/public/${slug}`, v); setDone(r.data.message); reset(); } catch (e) { setError(e.response?.data?.details?.[0]?.message || e.userMessage); }
  };
  if (done) return <Alert type="success">{done}</Alert>;
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Alert type="error">{error}</Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" error={errors.name?.message} {...register('name', { required: 'Enter your name', minLength: { value: 2, message: 'Name is too short' } })} />
        <Field label="Email" type="email" error={errors.email?.message} {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
        <Field label="Phone (optional)" type="tel" {...register('phone')} />
      </div>
      <Field as="textarea" rows={4} label={`Message for ${name}`} hint="Please do not share anything urgent or sensitive here." error={errors.message?.message} {...register('message', { maxLength: { value: 1000, message: 'Keep it under 1000 characters' } })} />
      <Button type="submit" loading={isSubmitting}>Send enquiry</Button>
    </form>
  );
}
