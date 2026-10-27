// src/components/Cliente/NavbarCliente.jsx
import { useNavigate, useLocation } from 'react-router-dom';
import { LogoutButton } from '../LogoutButton';
import { NotificationMenu } from '../Common/NotificationMenu';
import { Icon } from './icon';
import './CSS/Cliente.css'; // 👈 Importación de los estilos unificados

export const NavbarCliente = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const esActivo = (path) => {
    if (path === '/cliente/inicio') {
      return location.pathname === '/cliente/inicio';
    }
    return location.pathname.startsWith(path);
  };

  return (
    <header className="sd-navbar">
      <div className="sd-navbar__brand">
        <h2
          onClick={() => navigate('/cliente/inicio')}
          className="sd-navbar__logo"
        >
          <Icon name="cart" size={22} /> SmartDrop
        </h2>

        <nav className="sd-navbar__links">
          <button 
            className={`sd-navbar__link ${esActivo('/cliente/inicio') ? 'active' : ''}`} 
            onClick={() => navigate('/cliente/inicio')}
          >
            <Icon name="home" size={16} /> Inicio
          </button>
          <button 
            className={`sd-navbar__link ${esActivo('/cliente/locales') ? 'active' : ''}`} 
            onClick={() => navigate('/cliente/locales')}
          >
            <Icon name="store" size={16} /> Locales
          </button>
          <button 
            className={`sd-navbar__link ${esActivo('/cliente/pedidos') ? 'active' : ''}`} 
            onClick={() => navigate('/cliente/pedidos')}
          >
            <Icon name="package" size={16} /> Mis Pedidos
          </button>
          <button 
            className={`sd-navbar__link ${esActivo('/cliente/perfil') ? 'active' : ''}`} 
            onClick={() => navigate('/cliente/perfil')}
          >
            <Icon name="user" size={16} /> Mi Perfil
          </button>
          <button 
            className={`sd-navbar__link ${esActivo('/cliente/tablero') ? 'active' : ''}`} 
            onClick={() => navigate('/cliente/tablero')}
          >
            <Icon name="barChart" size={16} /> Mi Tablero
          </button>
        </nav>
      </div>

      {/* Contenedor para Notificaciones + Logout */}
      <div className="sd-navbar__actions">
        <NotificationMenu />
        <LogoutButton />
      </div>
    </header>
  );
};