<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

class AdminCreateCommand extends Command
{
    protected $signature = 'admin:create';

    protected $description = 'Create an admin user for the CMS';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $name = $this->ask('Name', 'Admin');
        $email = $this->ask('Email', 'admin@example.com');
        $password = $this->secret('Password (min 8 chars)');

        if (strlen($password) < 8) {
            $this->error('Password must be at least 8 characters.');

            return Command::FAILURE;
        }

        $user = User::create([
            'name' => $name,
            'email' => $email,
            'password' => $password,
            'is_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->info("Admin user '{$user->name}' created successfully!");
        $this->info("Email: {$user->email}");

        return Command::SUCCESS;
    }
}
