// src/components/Cliente/ClienteLayout.jsx
import { Outlet } from 'react-router-dom';
import { NavbarCliente } from './NavbarCliente';
import { CartFloatingButton } from './CartFloatingButton';
import './CSS/Cliente.css';

export const ClienteLayout = () => {
  return (
    <div className="sd-client-layout">
      <NavbarCliente />
      <main className="sd-client-layout__main">
        <Outlet />
      </main>
      <CartFloatingButton />
    </div>
  );
};