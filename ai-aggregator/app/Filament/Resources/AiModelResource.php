<?php

namespace App\Filament\Resources;

use App\Filament\Resources\AiModelResource\Pages;
use App\Models\AiModel;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Table;

class AiModelResource extends Resource
{
    protected static ?string $model = AiModel::class;

    protected static ?string $navigationIcon = 'heroicon-o-cpu-chip';

    protected static ?string $navigationGroup = 'Управление AI';

    protected static ?string $navigationLabel = 'Модели';

    protected static ?string $modelLabel = 'Модель';

    protected static ?string $pluralModelLabel = 'Модели';

    protected static ?int $navigationSort = 2;

    public static function form(Form $form): Form
    {
        return $form
            ->schema([
                Forms\Components\Section::make('Основная информация')
                    ->schema([
                        Forms\Components\Select::make('ai_provider_id')
                            ->label('Провайдер')
                            ->relationship('provider', 'name')
                            ->required(),
                        Forms\Components\TextInput::make('name')
                            ->label('Название')
                            ->required()
                            ->maxLength(255),
                        Forms\Components\TextInput::make('slug')
                            ->label('Slug')
                            ->required()
                            ->unique(ignoreRecord: true),
                        Forms\Components\TextInput::make('model_id')
                            ->label('ID модели (API)')
                            ->required(),
                        Forms\Components\Select::make('category')
                            ->label('Категория')
                            ->options([
                                'chat' => 'Чат',
                                'image' => 'Изображения',
                                'video' => 'Видео',
                                'audio' => 'Аудио',
                            ])
                            ->required(),
                        Forms\Components\Textarea::make('description')
                            ->label('Описание')
                            ->rows(2),
                    ])->columns(2),

                Forms\Components\Section::make('Ценообразование')
                    ->schema([
                        Forms\Components\TextInput::make('input_price_per_1k')
                            ->label('Цена за 1K входных токенов')
                            ->numeric()
                            ->step(0.000001),
                        Forms\Components\TextInput::make('output_price_per_1k')
                            ->label('Цена за 1K выходных токенов')
                            ->numeric()
                            ->step(0.000001),
                        Forms\Components\TextInput::make('price_per_generation')
                            ->label('Цена за генерацию (для медиа)')
                            ->numeric()
                            ->step(0.0001),
                        Forms\Components\TextInput::make('markup_multiplier')
                            ->label('Коэффициент наценки')
                            ->numeric()
                            ->step(0.01)
                            ->default(1.5),
                    ])->columns(2),

                Forms\Components\Section::make('Параметры модели')
                    ->schema([
                        Forms\Components\TextInput::make('max_tokens')
                            ->label('Макс. токенов')
                            ->numeric(),
                        Forms\Components\TextInput::make('context_window')
                            ->label('Контекстное окно')
                            ->numeric(),
                        Forms\Components\TextInput::make('max_tokens_param')
                            ->label('Параметр max_tokens')
                            ->default('max_tokens'),
                        Forms\Components\Toggle::make('supports_streaming')
                            ->label('Поддержка стриминга')
                            ->default(false),
                        Forms\Components\Toggle::make('is_active')
                            ->label('Активна')
                            ->default(true),
                        Forms\Components\TextInput::make('sort_order')
                            ->label('Сортировка')
                            ->numeric()
                            ->default(0),
                    ])->columns(2),

                Forms\Components\Section::make('Возможности и настройки')
                    ->schema([
                        Forms\Components\TagsInput::make('capabilities')
                            ->label('Возможности')
                            ->separator(','),
                        Forms\Components\KeyValue::make('default_settings')
                            ->label('Настройки по умолчанию'),
                    ])->columns(2),
            ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                Tables\Columns\TextColumn::make('provider.name')
                    ->label('Провайдер')
                    ->sortable(),
                Tables\Columns\TextColumn::make('name')
                    ->label('Название')
                    ->searchable(),
                Tables\Columns\TextColumn::make('model_id')
                    ->label('ID модели')
                    ->searchable()
                    ->toggleable(),
                Tables\Columns\BadgeColumn::make('category')
                    ->label('Категория')
                    ->colors([
                        'primary' => 'chat',
                        'success' => 'image',
                        'warning' => 'video',
                        'info' => 'audio',
                    ])
                    ->formatStateUsing(fn ($state) => match($state) {
                        'chat' => 'Чат',
                        'image' => 'Изображения',
                        'video' => 'Видео',
                        'audio' => 'Аудио',
                        default => $state,
                    }),
                Tables\Columns\TextColumn::make('markup_multiplier')
                    ->label('Наценка'),
                Tables\Columns\IconColumn::make('supports_streaming')
                    ->label('Стрим')
                    ->boolean(),
                Tables\Columns\IconColumn::make('is_active')
                    ->label('Активна')
                    ->boolean(),
                Tables\Columns\TextColumn::make('sort_order')
                    ->label('Сорт.')
                    ->sortable(),
            ])
            ->defaultSort('sort_order')
            ->filters([
                Tables\Filters\SelectFilter::make('category')
                    ->label('Категория')
                    ->options([
                        'chat' => 'Чат',
                        'image' => 'Изображения',
                        'video' => 'Видео',
                        'audio' => 'Аудио',
                    ]),
                Tables\Filters\SelectFilter::make('ai_provider_id')
                    ->label('Провайдер')
                    ->relationship('provider', 'name'),
                Tables\Filters\TernaryFilter::make('is_active')
                    ->label('Активна'),
            ])
            ->actions([
                Tables\Actions\EditAction::make()->label(''),
                Tables\Actions\Action::make('toggle')
                    ->label(fn ($record) => $record->is_active ? 'Выкл' : 'Вкл')
                    ->icon(fn ($record) => $record->is_active ? 'heroicon-o-pause' : 'heroicon-o-play')
                    ->color(fn ($record) => $record->is_active ? 'warning' : 'success')
                    ->action(fn ($record) => $record->update(['is_active' => !$record->is_active])),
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
            'index' => Pages\ListAiModels::route('/'),
            'create' => Pages\CreateAiModel::route('/create'),
            'edit' => Pages\EditAiModel::route('/{record}/edit'),
        ];
    }
}