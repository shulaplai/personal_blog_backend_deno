<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class CategorySeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $categories = [
            [
                'name' => '技術',
                'slug' => 'tech',
                'description' => '技術相關文章',
                'sort_order' => 1,
            ],
            [
                'name' => '生活',
                'slug' => 'life',
                'description' => '生活隨筆',
                'sort_order' => 2,
            ],
            [
                'name' => '隨筆',
                'slug' => 'essay',
                'description' => '雜文與隨筆',
                'sort_order' => 3,
            ],
        ];

        foreach ($categories as $category) {
            Category::firstOrCreate(
                ['slug' => $category['slug']],
                $category
            );
        }
    }
}
