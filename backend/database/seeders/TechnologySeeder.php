<?php

namespace Database\Seeders;

use App\Models\Technology;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class TechnologySeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $technologies = [
            ['name' => 'Laravel', 'slug' => 'laravel', 'icon_class' => 'devicon-laravel-plain'],
            ['name' => 'React', 'slug' => 'react', 'icon_class' => 'devicon-react-original'],
            ['name' => 'Vue.js', 'slug' => 'vuejs', 'icon_class' => 'devicon-vuejs-plain'],
            ['name' => 'Docker', 'slug' => 'docker', 'icon_class' => 'devicon-docker-plain'],
            ['name' => 'MySQL', 'slug' => 'mysql', 'icon_class' => 'devicon-mysql-plain'],
            ['name' => 'Redis', 'slug' => 'redis', 'icon_class' => 'devicon-redis-plain'],
            ['name' => 'Tailwind CSS', 'slug' => 'tailwindcss', 'icon_class' => 'devicon-tailwindcss-plain'],
            ['name' => 'TypeScript', 'slug' => 'typescript', 'icon_class' => 'devicon-typescript-plain'],
        ];

        foreach ($technologies as $technology) {
            Technology::firstOrCreate(
                ['slug' => $technology['slug']],
                $technology
            );
        }
    }
}
