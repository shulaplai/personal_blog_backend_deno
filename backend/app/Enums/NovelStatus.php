<?php

namespace App\Enums;

enum NovelStatus: string
{
    case Ongoing = 'ongoing';
    case Completed = 'completed';
    case Hiatus = 'hiatus';
    case Draft = 'draft';
}
