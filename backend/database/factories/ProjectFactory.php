<?php

namespace Database\Factories;

use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Project>
 */
class ProjectFactory extends Factory
{
    protected $model = Project::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'title' => fake()->sentence(3),
            'slug' => fake()->unique()->slug(),
            'short_description' => fake()->sentence(),
            'content' => fake()->paragraphs(3, true),
            'cover_image' => null,
            'project_url' => fake()->url(),
            'github_url' => 'https://github.com/'.fake()->userName().'/'.fake()->slug(),
            'status' => fake()->randomElement(['draft', 'published', 'archived']),
            'is_featured' => false,
            'sort_order' => fake()->numberBetween(0, 100),
            'completed_at' => fake()->optional()->date(),
        ];
    }

    public function published(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'published',
        ]);
    }

    public function draft(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'draft',
        ]);
    }
}
