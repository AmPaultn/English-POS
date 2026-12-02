'use client';
import { useState, useEffect } from 'react';

export const CountdownTimer = ({ expiryDate }: { expiryDate: string | Date }) => {
    const calculateRemainingTime = () => {
        const difference = new Date(expiryDate).getTime() - new Date().getTime();
        let remaining = { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true };

        if (difference > 0) {
            remaining = {
                days: Math.floor(difference / (1000 * 60 * 60 * 24)),
                hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
                minutes: Math.floor((difference / 1000 / 60) % 60),
                seconds: Math.floor((difference / 1000) % 60),
                isExpired: false
            };
        }
        return remaining;
    };

    const [remainingTime, setRemainingTime] = useState(calculateRemainingTime);

    useEffect(() => {
        const timer = setTimeout(() => {
            setRemainingTime(calculateRemainingTime());
        }, 1000);

        return () => clearTimeout(timer);
    });
    
    if (remainingTime.isExpired) {
        return <span className="font-mono text-red-500">Expired</span>;
    }

    return (
        <span className="font-mono text-blue-800 dark:text-blue-300">
            {remainingTime.days > 0 && `${remainingTime.days}d `}
            {remainingTime.hours.toString().padStart(2, '0')}:
            {remainingTime.minutes.toString().padStart(2, '0')}:
            {remainingTime.seconds.toString().padStart(2, '0')}
        </span>
    );
};
