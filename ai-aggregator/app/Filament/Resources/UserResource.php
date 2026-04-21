<?php

namespace App\Filament\Resources;

use App\Filament\Resources\UserResource\Pages;
use App\Models\User;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;

class UserResource extends Resource
{
    protected static ?string $model = User::class;

    protected static ?string $navigationIcon = 'heroicon-o-users';

    protected static ?string $navigationGroup = 'Управление пользователями';

    protected static ?string $navigationLabel = 'Пользователи';

    protected static ?string $modelLabel = 'Пользователь';

    protected static ?string $pluralModelLabel = 'Пользователи';

    protected static ?int $navigationSort = 1;

    public static function form(Form $form): Form
    {
        return $form
            ->schema([
                Forms\Components\Section::make('Информация о пользователе')
                    ->schema([
                        Forms\Components\TextInput::make('name')
                            ->label('Имя')
                            ->required()
                            ->maxLength(255),
                        Forms\Components\TextInput::make('email')
                            ->label('Email')
                            ->email()
                            ->maxLength(255),
                        Forms\Components\TextInput::make('telegram_id')
                            ->label('Telegram ID')
                            ->maxLength(255),
                        Forms\Components\TextInput::make('password')
                            ->label('Пароль')
                            ->password()
                            ->dehydrated(fn ($state) => filled($state))
                            ->required(fn (string $context): bool => $context === 'create'),
                    ])->columns(2),

                Forms\Components\Section::make('Балансы')
                    ->schema([
                        Forms\Components\TextInput::make('credit_balance')
                            ->label('Баланс кредитов')
                            ->numeric()
                            ->default(0),
                        Forms\Components\TextInput::make('partner_balance')
                            ->label('Партнёрский баланс')
                            ->numeric()
                            ->default(0),
                    ])->columns(2),

                Forms\Components\Section::make('Реферальная программа')
                    ->schema([
                        Forms\Components\TextInput::make('referral_code')
                            ->label('Реферальный код')
                            ->disabled()
                            ->dehydrated(false),
                        Forms\Components\Select::make('referrer_id')
                            ->label('Пригласивший')
                            ->relationship('referrer', 'name')
                            ->searchable()
                            ->preload(),
                    ])->columns(2),

                Forms\Components\Section::make('Статус')
                    ->schema([
                        Forms\Components\DateTimePicker::make('banned_at')
                            ->label('Дата бана'),
                        Forms\Components\DateTimePicker::make('email_verified_at')
                            ->label('Email подтверждён'),
                    ])->columns(2),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                Tables\Columns\TextColumn::make('id')
                    ->label('ID')
                    ->sortable(),
                Tables\Columns\TextColumn::make('name')
                    ->label('Имя')
                    ->searchable(),
                Tables\Columns\TextColumn::make('email')
                    ->label('Email')
                    ->searchable(),
                Tables\Columns\TextColumn::make('telegram_id')
                    ->label('Telegram')
                    ->searchable()
                    ->toggleable(),
                Tables\Columns\TextColumn::make('credit_balance')
                    ->label('Кредиты')
                    ->numeric(2)
                    ->sortable(),
                Tables\Columns\TextColumn::make('partner_balance')
                    ->label('Партнёрский')
                    ->numeric(2)
                    ->sortable(),
                Tables\Columns\TextColumn::make('referrer.name')
                    ->label('Пригласил')
                    ->toggleable(),
                Tables\Columns\TextColumn::make('referrals_count')
                    ->counts('referrals')
                    ->label('Рефералы'),
                Tables\Columns\IconColumn::make('banned_at')
                    ->label('Бан')
                    ->boolean()
                    ->getStateUsing(fn ($record) => $record->banned_at !== null),
                Tables\Columns\TextColumn::make('created_at')
                    ->label('Регистрация')
                    ->dateTime('d.m.Y H:i')
                    ->sortable()
                    ->toggleable(),
            ])
            ->filters([
                Tables\Filters\Filter::make('banned')
                    ->label('Заблокированные')
                    ->query(fn (Builder $query): Builder => $query->whereNotNull('banned_at')),
                Tables\Filters\Filter::make('has_balance')
                    ->label('С балансом')
                    ->query(fn (Builder $query): Builder => $query->where('credit_balance', '>', 0)),
            ])
            ->actions([
                Tables\Actions\EditAction::make()->label(''),
                Tables\Actions\Action::make('ban')
                    ->label('Заблокировать')
                    ->icon('heroicon-o-no-symbol')
                    ->color('danger')
                    ->requiresConfirmation()
                    ->modalHeading('Заблокировать пользователя?')
                    ->visible(fn ($record) => $record->banned_at === null)
                    ->action(fn ($record) => $record->update(['banned_at' => now()])),
                Tables\Actions\Action::make('unban')
                    ->label('Разблокировать')
                    ->icon('heroicon-o-check-circle')
                    ->color('success')
                    ->requiresConfirmation()
                    ->modalHeading('Разблокировать пользователя?')
                    ->visible(fn ($record) => $record->banned_at !== null)
                    ->action(fn ($record) => $record->update(['banned_at' => null])),
                Tables\Actions\Action::make('addCredits')
                    ->label('Начислить')
                    ->icon('heroicon-o-plus-circle')
                    ->color('success')
                    ->modalHeading('Начисление кредитов')
                    ->form([
                        Forms\Components\TextInput::make('amount')
                            ->label('Сумма')
                            ->numeric()
                            ->required()
                            ->minValue(0.01),
                        Forms\Components\TextInput::make('reason')
                            ->label('Причина')
                            ->required(),
                    ])
                    ->action(function ($record, array $data) {
                        app(\App\Services\BalanceService::class)->addCredits(
                            $record,
                            $data['amount'],
                            'admin_adjustment',
                            $data['reason']
                        );
                    }),
            ])
            ->bulkActions([
                Tables\Actions\BulkActionGroup::make([
                    Tables\Actions\DeleteBulkAction::make()->label('Удалить'),
                ]),
            ]);
    }

    public static function getRelations(): array
    {
        return [];
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListUsers::route('/'),
            'create' => Pages\CreateUser::route('/create'),
            'edit' => Pages\EditUser::route('/{record}/edit'),
        ];
    }
}