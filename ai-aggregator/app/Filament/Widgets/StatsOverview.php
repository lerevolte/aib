<?php

namespace App\Filament\Widgets;

use App\Models\Payment;
use App\Models\Transaction;
use App\Models\User;
use Filament\Widgets\StatsOverviewWidget as BaseWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;

class StatsOverview extends BaseWidget
{
    protected function getStats(): array
    {
        $totalUsers = User::count();
        $newUsersToday = User::whereDate('created_at', today())->count();
        
        $totalRevenue = Payment::where('status', 'completed')->sum('amount');
        $todayRevenue = Payment::where('status', 'completed')
            ->whereDate('created_at', today())
            ->sum('amount');

        $totalCreditsUsed = Transaction::where('type', 'credit_usage')
            ->sum('amount') * -1;

        $activeSubscriptions = \App\Models\Subscription::where('status', 'active')
            ->where(function ($q) {
                $q->whereNull('ends_at')->orWhere('ends_at', '>', now());
            })
            ->count();

        return [
            Stat::make('Всего пользователей', $totalUsers)
                ->description("+{$newUsersToday} сегодня")
                ->descriptionIcon('heroicon-m-arrow-trending-up')
                ->color('success'),

            Stat::make('Общий доход', '$' . number_format($totalRevenue, 2))
                ->description('+$' . number_format($todayRevenue, 2) . ' сегодня')
                ->descriptionIcon('heroicon-m-arrow-trending-up')
                ->color('success'),

            Stat::make('Использовано кредитов', number_format($totalCreditsUsed, 0))
                ->description('Всего')
                ->color('warning'),

            Stat::make('Активные подписки', $activeSubscriptions)
                ->description('Текущие')
                ->color('primary'),
        ];
    }
}