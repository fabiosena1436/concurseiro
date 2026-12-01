import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { Loader } from './Loader';

export const AdminRoute: React.FC = () => {
    const { user, loading, isAdmin } = useAuth();
    const location = useLocation();

    if (loading) {
        return <Loader />;
    }

    if (!user) {
        const returnTo = `${location.pathname}${location.search}${location.hash}`;
        return <Navigate to="/login" state={{returnTo}} replace />;
    }

    if (!isAdmin) {
        return <Navigate to="/dashboard" />;
    }

    return <Outlet />;
};
