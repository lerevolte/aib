<?php

namespace App\Filament\Resources;

use App\Filament\Resources\PlanResource\Pages;
use App\Models\Plan;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Table;

class PlanResource extends Resource
{
    protected static ?string $model = Plan::class;

    protected static ?string $navigationIcon = 'heroicon-o-credit-card';

    protected static ?string $navigationGroup = 'Биллинг';

    protected static ?string $navigationLabel = 'Тарифы';

    protected static ?string $modelLabel = 'Тариф';

    protected static ?string $pluralModelLabel = 'Тарифы';

    protected static ?int $navigationSort = 1;

    public static function form(Form $form): Form
    {
        return $form
            ->schema([
                Forms\Components\Section::make('Информация о тарифе')
                    ->schema([
                        Forms\Components\TextInput::make('name')
                            ->label('Название')
                            ->required()
                            ->maxLength(255),
                        Forms\Components\TextInput::make('slug')
                            ->label('Slug')
                            ->required()
                            ->unique(ignoreRecord: true),
                        Forms\Components\Textarea::make('description')
                            ->label('Описание')
                            ->rows(2),
                    ])->columns(2),

                Forms\Components\Section::make('Стоимость')
                    ->schema([
                        Forms\Components\TextInput::make('price')
                            ->label('Цена')
                            ->numeric()
                            ->required()
                            ->prefix('$'),
                        Forms\Components\Select::make('currency')
                            ->label('Валюта')
                            ->options([
                                'USD' => 'USD',
                                'EUR' => 'EUR',
                                'RUB' => 'RUB',
                            ])
                            ->default('USD'),
                        Forms\Components\Select::make('billing_period')
                            ->label('Период')
                            ->options([
                                'monthly' => 'Месяц',
                                'yearly' => 'Год',
                            ])
                            ->default('monthly'),
                        Forms\Components\TextInput::make('credits')
                            ->label('Кредитов включено')
                            ->numeric()
                            ->required(),
                    ])->columns(2),

                Forms\Components\Section::make('Настройки')
                    ->schema([
                        Forms\Components\TagsInput::make('features')
                            ->label('Возможности')
                            ->separator(','),
                        Forms\Components\TagsInput::make('allowed_models')
                            ->label('Доступные модели')
                            ->separator(',')
                            ->helperText('Оставьте пустым для доступа ко всем моделям'),
                        Forms\Components\TextInput::make('sort_order')
                            ->label('Сортировка')
                            ->numeric()
                            ->default(0),
                        Forms\Components\Toggle::make('is_active')
                            ->label('Активен')
                            ->default(true),
                    ])->columns(2),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                Tables\Columns\TextColumn::make('name')
                    ->label('Название')
                    ->searchable(),
                Tables\Columns\TextColumn::make('slug')
                    ->label('Slug'),
                Tables\Columns\TextColumn::make('price')
                    ->label('Цена')
                    ->money('USD')
                    ->sortable(),
                Tables\Columns\BadgeColumn::make('billing_period')
                    ->label('Период')
                    ->formatStateUsing(fn ($state) => $state === 'monthly' ? 'Месяц' : 'Год'),
                Tables\Columns\TextColumn::make('credits')
                    ->label('Кредиты')
                    ->numeric()
                    ->sortable(),
                Tables\Columns\TextColumn::make('subscriptions_count')
                    ->counts('subscriptions')
                    ->label('Подписчиков'),
                Tables\Columns\IconColumn::make('is_active')
                    ->label('Активен')
                    ->boolean(),
                Tables\Columns\TextColumn::make('sort_order')
                    ->label('Сорт.')
                    ->sortable(),
            ])
            ->defaultSort('sort_order')
            ->filters([
                Tables\Filters\TernaryFilter::make('is_active')
                    ->label('Активен'),
            ])
            ->actions([
                Tables\Actions\EditAction::make()->label(''),
            ])
            ->bulkActions([
                Tables\Actions\BulkActionGroup::make([
                    Tables\Actions\DeleteBulkAction::make()->label('Удалить'),
                ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListPlans::route('/'),
            'create' => Pages\CreatePlan::route('/create'),
            'edit' => Pages\EditPlan::route('/{record}/edit'),
        ];
    }
}