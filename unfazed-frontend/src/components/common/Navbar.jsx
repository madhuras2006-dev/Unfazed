import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from './Button.jsx';
import Logo from './Logo.jsx';

export default function Navbar() {
  const { isAuthenticated } = useAuth();
  return (
    <header className="border-b border-mist-200 bg-mist-50/90 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6" aria-label="Main">
        <Link to="/" aria-label="Unfazed home"><Logo /></Link>
        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <Button to="/dashboard" size="sm">Open dashboard</Button>
          ) : (
            <>
              <Button to="/login" variant="ghost" size="sm">Log in</Button>
              <Button to="/register" size="sm">Create your link</Button>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
