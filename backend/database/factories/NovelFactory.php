<?php

namespace Database\Factories;

use App\Models\Novel;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Novel>
 */
class NovelFactory extends Factory
{
    protected $model = Novel::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'title' => fake()->sentence(3),
            'slug' => fake()->unique()->slug(),
            'description' => fake()->paragraph(),
            'cover_image' => null,
            'genre' => fake()->randomElement(['fantasy', 'sci-fi', 'romance', 'mystery', 'horror', 'thriller']),
            'status' => fake()->randomElement(['ongoing', 'completed', 'hiatus']),
            'is_featured' => false,
            'view_count' => fake()->numberBetween(0, 5000),
        ];
    }

    public function ongoing(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'ongoing',
        ]);
    }

    public function completed(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'completed',
        ]);
    }

    public function hiatus(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'hiatus',
        ]);
    }
}
