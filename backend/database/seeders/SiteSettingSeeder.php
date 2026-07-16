<?php

namespace Database\Seeders;

use App\Models\SiteSetting;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class SiteSettingSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $settings = [
            ['key' => 'site_name', 'value' => 'My Personal Blog', 'type' => 'string'],
            ['key' => 'site_description', 'value' => '分享技術、生活與創作', 'type' => 'string'],
            ['key' => 'about_me', 'value' => 'Hello! I am a developer passionate about web technologies.', 'type' => 'text'],
            ['key' => 'social_github', 'value' => 'https://github.com/shulaplai', 'type' => 'url'],
            ['key' => 'social_linkedin', 'value' => '', 'type' => 'url'],
            ['key' => 'home_seo_title', 'value' => 'Personal Blog - Tech & Life', 'type' => 'string'],
            ['key' => 'home_seo_description', 'value' => '分享技術文章、專案作品與小說創作', 'type' => 'string'],
        ];

        foreach ($settings as $setting) {
            SiteSetting::firstOrCreate(
                ['key' => $setting['key']],
                $setting
            );
        }
    }
}
