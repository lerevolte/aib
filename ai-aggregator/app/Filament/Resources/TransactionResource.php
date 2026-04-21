<?php

namespace App\Filament\Resources;

use App\Filament\Resources\TransactionResource\Pages;
use App\Models\Transaction;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;

class TransactionResource extends Resource
{
    protected static ?string $model = Transaction::class;

    protected static ?string $navigationIcon = 'heroicon-o-banknotes';

    protected static ?string $navigationGroup = 'Биллинг';

    protected static ?string $navigationLabel = 'Транзакции';

    protected static ?string $modelLabel = 'Транзакция';

    protected static ?string $pluralModelLabel = 'Транзакции';

    protected static ?int $navigationSort = 3;

    public static function form(Form $form): Form
    {
        return $form
            ->schema([
                Forms\Components\Select::make('user_id')
                    ->label('Пользователь')
                    ->relationship('user', 'name')
                    ->searchable()
                    ->required(),
                Forms\Components\Select::make('type')
                    ->label('Тип')
                    ->options([
                        'subscription_payment' => 'Оплата подписки',
                        'credit_purchase' => 'Покупка кредитов',
                        'credit_usage' => 'Использование',
                        'referral_bonus' => 'Реферальный бонус',
                        'admin_adjustment' => 'Корректировка',
                        'refund' => 'Возврат',
                    ])
                    ->required(),
                Forms\Components\TextInput::make('amount')
                    ->label('Сумма')
                    ->numeric()
                    ->required(),
                Forms\Components\Select::make('balance_type')
                    ->label('Тип баланса')
                    ->options([
                        'credit' => 'Кредитный',
                        'partner' => 'Партнёрский',
                    ])
                    ->required(),
                Forms\Components\Textarea::make('description')
                    ->label('Описание'),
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
                    ->searchable()
                    ->sortable(),
                Tables\Columns\BadgeColumn::make('type')
                    ->label('Тип')
                    ->formatStateUsing(fn ($state) => match($state) {
                        'subscription_payment' => 'Подписка',
                        'credit_purchase' => 'Покупка',
                        'credit_usage' => 'Использование',
                        'referral_bonus' => 'Реферал',
                        'admin_adjustment' => 'Корректировка',
                        'refund' => 'Возврат',
                        default => $state,
                    })
                    ->colors([
                        'success' => fn ($state) => in_array($state, ['subscription_payment', 'credit_purchase', 'referral_bonus']),
                        'danger' => 'credit_usage',
                        'warning' => 'admin_adjustment',
                        'gray' => 'refund',
                    ]),
                Tables\Columns\TextColumn::make('amount')
                    ->label('Сумма')
                    ->numeric(2)
                    ->color(fn ($record) => $record->amount >= 0 ? 'success' : 'danger'),
                Tables\Columns\TextColumn::make('balance_before')
                    ->label('До')
                    ->numeric(2)
                    ->toggleable(),
                Tables\Columns\TextColumn::make('balance_after')
                    ->label('После')
                    ->numeric(2),
                Tables\Columns\BadgeColumn::make('balance_type')
                    ->label('Баланс')
                    ->formatStateUsing(fn ($state) => $state === 'credit' ? 'Кредитный' : 'Партнёрский'),
                Tables\Columns\TextColumn::make('description')
                    ->label('Описание')
                    ->limit(30)
                    ->toggleable(),
                Tables\Columns\TextColumn::make('created_at')
                    ->label('Дата')
                    ->dateTime('d.m.Y H:i')
                    ->sortable(),
            ])
            ->defaultSort('created_at', 'desc')
            ->filters([
                Tables\Filters\SelectFilter::make('type')
                    ->label('Тип')
                    ->options([
                        'subscription_payment' => 'Оплата подписки',
                        'credit_purchase' => 'Покупка кредитов',
                        'credit_usage' => 'Использование',
                        'referral_bonus' => 'Реферальный бонус',
                        'admin_adjustment' => 'Корректировка',
                        'refund' => 'Возврат',
                    ]),
                Tables\Filters\SelectFilter::make('balance_type')
                    ->label('Тип баланса')
                    ->options([
                        'credit' => 'Кредитный',
                        'partner' => 'Партнёрский',
                    ]),
                Tables\Filters\Filter::make('created_at')
                    ->label('Период')
                    ->form([
                        Forms\Components\DatePicker::make('from')->label('От'),
                        Forms\Components\DatePicker::make('until')->label('До'),
                    ])
                    ->query(function (Builder $query, array $data): Builder {
                        return $query
                            ->when($data['from'], fn ($q, $date) => $q->whereDate('created_at', '>=', $date))
                            ->when($data['until'], fn ($q, $date) => $q->whereDate('created_at', '<=', $date));
                    }),
            ])
            ->actions([
                Tables\Actions\ViewAction::make()->label(''),
            ])
            ->bulkActions([]);
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListTransactions::route('/'),
        ];
    }

    public static function canCreate(): bool
    {
        return false;
    }
}