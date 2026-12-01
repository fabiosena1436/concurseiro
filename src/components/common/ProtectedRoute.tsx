import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { Loader } from '../common/Loader';

export const ProtectedRoute: React.FC = () => {
    const { user, loading } = useAuth();
    const location = useLocation();

    if (loading) {
        return <Loader />;
    }

    if (!user) {
        const returnTo = `${location.pathname}${location.search}${location.hash}`;
        return <Navigate to="/login" state={{returnTo}} replace />;
    }

    return <Outlet />;
};
