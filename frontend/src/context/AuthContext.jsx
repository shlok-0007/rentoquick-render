import { createContext, useState, useEffect, useContext, useCallback } from 'react';
import { authAPI, notificationsAPI, pushAPI } from '../api';
import io from 'socket.io-client';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [socket, setSocket] = useState(null);
    const [notifications, setNotifications] = useState([]);

    const fetchNotifications = async () => {
        try {
            const res = await notificationsAPI.getAll();
            setNotifications(res.data.notifications || []);
        } catch {
            // ignore - user might not be authenticated
        }
    };

    const subscribeToPush = useCallback(async (requestPermission = false) => {
        const key = import.meta.env.VITE_VAPID_PUBLIC_KEY;
        const token = localStorage.getItem('rq_token');
        if (!key || !token || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
        try {
            const permission = requestPermission ? await Notification.requestPermission() : Notification.permission;
            if (permission !== 'granted') return;
            await navigator.serviceWorker.register('/push-worker.js');
            const registration = await navigator.serviceWorker.ready;
            const existing = await registration.pushManager.getSubscription();
            const subscription = existing || await registration.pushManager.subscribe({
                userVisibleOnly: true, applicationServerKey: key,
            });
            if (token === localStorage.getItem('rq_token')) await pushAPI.subscribe(subscription);
        } catch (err) {
            console.error('Push notification subscription failed:', err);
        }
    }, []);

    useEffect(() => {
        let current = true;
        const token = localStorage.getItem('rq_token');
        if (!token) {
            setLoading(false);
            return;
        }
        authAPI.getMe().then(({ data }) => {
            if (!current || token !== localStorage.getItem('rq_token')) return;
            localStorage.setItem('rq_user', JSON.stringify(data.user));
            setUser(data.user);
            initSocket();
            fetchNotifications();
            subscribeToPush();
        }).catch(() => {
            if (current && token === localStorage.getItem('rq_token')) localStorage.removeItem('rq_user');
        }).finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [subscribeToPush]);

    const initSocket = () => {
        const token = localStorage.getItem('rq_token');
        // In production the API is served from the same origin, so connect to
        // the current host (undefined = same origin). Only fall back to the
        // local API server during development.
        const socketUrl = import.meta.env.VITE_API_URL
            || (import.meta.env.DEV ? 'http://localhost:5000' : undefined);
        const newSocket = io(socketUrl, {
            auth: { token }
        });
        newSocket.on('connect', () => newSocket.emit('join'));

        newSocket.on('notification', (notif) => {
            setNotifications(prev => [notif, ...prev]);
            toast(notif.title, {
                icon: '🔔',
                duration: 5000,
            });
        });

        setSocket(newSocket);
    };

    const login = useCallback(async (email, password) => {
        const res = await authAPI.login({ email, password });
        if (res.data.requiresVerification) return res.data;
        const { token, user } = res.data;
        localStorage.setItem('rq_token', token);
        localStorage.setItem('rq_user', JSON.stringify(user));
        setUser(user);
        initSocket();
        fetchNotifications();
        subscribeToPush();
        return { user, requiresVerification: !user.isEmailVerified };
    }, [subscribeToPush]);

    const googleLogin = useCallback(async (credential) => {
        const res = await authAPI.googleLogin(credential);
        if (res.data.requiresVerification) return res.data;
        const { token, user } = res.data;
        localStorage.setItem('rq_token', token);
        localStorage.setItem('rq_user', JSON.stringify(user));
        setUser(user);
        initSocket();
        fetchNotifications();
        subscribeToPush();
        return user;
    }, [subscribeToPush]);

    const register = useCallback(async (data) => {
        const res = await authAPI.register(data);
        const { email, emailSent } = res.data;
        return { email, emailSent };
    }, []);

    const verifyEmail = useCallback(async (email, otp) => {
        const res = await authAPI.verifyEmail({ email, otp });
        if (res.data.requiresVerification) return res.data;
        const { token, user } = res.data;
        localStorage.setItem('rq_token', token);
        localStorage.setItem('rq_user', JSON.stringify(user));
        setUser(user);
        initSocket();
        fetchNotifications();
        subscribeToPush();
        return user;
    }, [subscribeToPush]);

    const logout = useCallback(async () => {
        if (socket) socket.disconnect();
        try {
            const registration = await navigator.serviceWorker?.getRegistration();
            const subscription = await registration?.pushManager.getSubscription();
            if (subscription) {
                try {
                    await pushAPI.unsubscribe(subscription.endpoint);
                } finally {
                    await subscription.unsubscribe();
                }
            }
        } catch (err) {
            console.error('Push notification cleanup failed:', err);
        }
        localStorage.removeItem('rq_token');
        localStorage.removeItem('rq_user');
        setUser(null);
        setSocket(null);
        setNotifications([]);
    }, [socket]);

    const updateUser = useCallback((updatedUser) => {
        setUser(updatedUser);
        localStorage.setItem('rq_user', JSON.stringify(updatedUser));
    }, []);

    const clearNotifications = useCallback(async () => {
        setNotifications([]);
        try {
            await notificationsAPI.markAllRead();
        } catch { /* The next notification fetch restores server state. */ }
    }, []);

    const isAuthenticated = !!user;

    return (
        <AuthContext.Provider value={{
            user, loading, isAuthenticated, login, googleLogin, register, verifyEmail, logout, updateUser,
            notifications, setNotifications, clearNotifications, socket, subscribeToPush
        }}>
            {children}
        </AuthContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
};
