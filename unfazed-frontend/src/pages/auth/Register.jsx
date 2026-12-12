import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import AuthShell from './AuthShell.jsx';
import Field from '../../components/common/Field.jsx';
import Button from '../../components/common/Button.jsx';
import Alert from '../../components/common/Alert.jsx';

export default function Register() {
  const { register: signUp, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  if (isAuthenticated) return <Navigate to="/dashboard/profile" replace />;

  const onSubmit = async (data) => {
    setServerError('');
    try {
      await signUp(data);
      navigate('/dashboard/profile', { replace: true });
    } catch (err) {
      setServerError(err.userMessage);
    }
  };

  return (
    <AuthShell
      title="Create your practice link"
      subtitle="It takes a minute. You can edit everything later."
      footer={<>Already have an account? <Link to="/login" className="font-semibold text-pine-900 underline">Log in</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Alert type="error">{serverError}</Alert>
        <Field label="Full name" autoComplete="name" placeholder="Dr. Asha Rao" error={errors.name?.message}
          {...register('name', { required: 'Enter your name', minLength: { value: 2, message: 'Name is too short' } })} />
        <Field label="Email" type="email" autoComplete="email" error={errors.email?.message}
          {...register('email', { required: 'Enter your email', pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter a valid email' } })} />
        <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.password?.message}
          {...register('password', { required: 'Choose a password', minLength: { value: 8, message: 'Use at least 8 characters' } })} />
        <Button type="submit" loading={isSubmitting} className="w-full">Create account</Button>
      </form>
    </AuthShell>
  );
}
