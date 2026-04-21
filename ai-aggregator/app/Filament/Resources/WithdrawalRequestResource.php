<?php

namespace App\Filament\Resources;

use App\Filament\Resources\WithdrawalRequestResource\Pages;
use App\Models\WithdrawalRequest;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Table;
use Filament\Notifications\Notification;

class WithdrawalRequestResource extends Resource
{
    protected static ?string $model = WithdrawalRequest::class;

    protected static ?string $navigationIcon = 'heroicon-o-arrow-up-tray';

    protected static ?string $navigationGroup = 'Биллинг';

    protected static ?string $navigationLabel = 'Заявки на вывод';

    protected static ?string $modelLabel = 'Заявка на вывод';

    protected static ?string $pluralModelLabel = 'Заявки на вывод';

    protected static ?int $navigationSort = 4;

    public static function form(Form $form): Form
    {
        return $form
            ->schema([
                Forms\Components\Select::make('user_id')
                    ->label('Пользователь')
                    ->relationship('user', 'name')
                    ->disabled(),
                Forms\Components\TextInput::make('amount')
                    ->label('Сумма')
                    ->disabled(),
                Forms\Components\TextInput::make('currency')
                    ->label('Валюта')
                    ->disabled(),
                Forms\Components\TextInput::make('method')
                    ->label('Способ')
                    ->disabled(),
                Forms\Components\Select::make('status')
                    ->label('Статус')
                    ->options([
                        'pending' => 'Ожидает',
                        'approved' => 'Одобрена',
                        'rejected' => 'Отклонена',
                        'completed' => 'Выполнена',
                    ]),
                Forms\Components\KeyValue::make('payment_details')
                    ->label('Реквизиты')
                    ->disabled(),
                Forms\Components\Textarea::make('admin_comment')
                    ->label('Комментарий администратора'),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                Tables\Columns\TextColumn::make('id')
                    ->label('ID')
                    ->sortable(),
                Tables\Columns\TextColumn::make('user.name')
                    ->label('Пользователь')
                    ->searchable(),
                Tables\Columns\TextColumn::make('user.email')
                    ->label('Email')
                    ->searchable()
                    ->toggleable(),
                Tables\Columns\TextColumn::make('amount')
                    ->label('Сумма')
                    ->money('USD')
                    ->sortable(),
                Tables\Columns\BadgeColumn::make('method')
                    ->label('Способ')
                    ->formatStateUsing(fn ($state) => match($state) {
                        'bank_transfer' => 'Банк. перевод',
                        'crypto' => 'Крипто',
                        'internal_transfer' => 'Внутренний',
                        default => $state,
                    })
                    ->colors([
                        'primary' => 'bank_transfer',
                        'success' => 'crypto',
                        'info' => 'internal_transfer',
                    ]),
                Tables\Columns\BadgeColumn::make('status')
                    ->label('Статус')
                    ->formatStateUsing(fn ($state) => match($state) {
                        'pending' => 'Ожидает',
                        'approved' => 'Одобрена',
                        'rejected' => 'Отклонена',
                        'completed' => 'Выполнена',
                        default => $state,
                    })
                    ->colors([
                        'warning' => 'pending',
                        'info' => 'approved',
                        'danger' => 'rejected',
                        'success' => 'completed',
                    ]),
                Tables\Columns\TextColumn::make('created_at')
                    ->label('Создана')
                    ->dateTime('d.m.Y H:i')
                    ->sortable(),
                Tables\Columns\TextColumn::make('processed_at')
                    ->label('Обработана')
                    ->dateTime('d.m.Y H:i')
                    ->toggleable(),
            ])
            ->defaultSort('created_at', 'desc')
            ->filters([
                Tables\Filters\SelectFilter::make('status')
                    ->label('Статус')
                    ->options([
                        'pending' => 'Ожидает',
                        'approved' => 'Одобрена',
                        'rejected' => 'Отклонена',
                        'completed' => 'Выполнена',
                    ]),
                Tables\Filters\SelectFilter::make('method')
                    ->label('Способ')
                    ->options([
                        'bank_transfer' => 'Банк. перевод',
                        'crypto' => 'Крипто',
                        'internal_transfer' => 'Внутренний',
                    ]),
            ])
            ->actions([
                Tables\Actions\Action::make('approve')
                    ->label('Одобрить')
                    ->icon('heroicon-o-check')
                    ->color('success')
                    ->requiresConfirmation()
                    ->modalHeading('Одобрить заявку?')
                    ->visible(fn ($record) => $record->status === 'pending')
                    ->action(function ($record) {
                        $record->approve();
                        Notification::make()
                            ->success()
                            ->title('Заявка одобрена')
                            ->send();
                    }),
                Tables\Actions\Action::make('reject')
                    ->label('Отклонить')
                    ->icon('heroicon-o-x-mark')
                    ->color('danger')
                    ->modalHeading('Отклонить заявку')
                    ->form([
                        Forms\Components\Textarea::make('reason')
                            ->label('Причина отклонения')
                            ->required(),
                    ])
                    ->visible(fn ($record) => $record->status === 'pending')
                    ->action(function ($record, array $data) {
                        $record->reject($data['reason']);
                        $record->user->increment('partner_balance', $record->amount);
                        Notification::make()
                            ->success()
                            ->title('Заявка отклонена')
                            ->send();
                    }),
                Tables\Actions\Action::make('complete')
                    ->label('Выполнено')
                    ->icon('heroicon-o-check-circle')
                    ->color('success')
                    ->requiresConfirmation()
                    ->modalHeading('Отметить как выполненную?')
                    ->visible(fn ($record) => $record->status === 'approved')
                    ->action(function ($record) {
                        $record->complete();
                        Notification::make()
                            ->success()
                            ->title('Заявка выполнена')
                            ->send();
                    }),
                Tables\Actions\ViewAction::make()->label(''),
            ])
            ->bulkActions([]);
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListWithdrawalRequests::route('/'),
            'view' => Pages\ViewWithdrawalRequest::route('/{record}'),
        ];
    }

    public static function canCreate(): bool
    {
        return false;
    }
}