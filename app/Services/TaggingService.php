<?php

namespace App\Services;

class TaggingService
{
    private const THEME_KEYWORDS = [
        'Accueil' => ['accueil', 'sourire', 'chaleureux', 'poli', 'welcome', 'friendly', 'reception', 'réception', 'ترحيب', 'استقبال'],
        'Service' => ['service', 'serveur', 'serveuse', 'personnel', 'équipe', 'equipe', 'staff', 'waiter', 'attentif', 'خدمة'],
        'Propreté' => ['propre', 'propreté', 'proprete', 'hygiène', 'hygiene', 'sale', 'clean', 'dirty', 'toilettes', 'chambre', 'نظافة'],
        'Rapidité' => ['rapide', 'attente', 'lent', 'long', 'vite', 'temps', 'fast', 'slow', 'wait', 'delay', 'سريع', 'انتظار'],
        'Qualité' => ['qualité', 'qualite', 'excellent', 'délicieux', 'delicieux', 'frais', 'bon', 'mauvais', 'quality', 'fresh', 'delicious', 'جودة'],
        'Prix' => ['prix', 'cher', 'tarif', 'addition', 'rapport', 'abordable', 'price', 'expensive', 'value', 'سعر'],
        'Ambiance' => ['ambiance', 'décor', 'decor', 'musique', 'calme', 'bruit', 'confort', 'atmosphere', 'cozy', 'music', 'جو'],
    ];

    /**
     * @param array<int, array<string, mixed>> $questions
     * @param array<string, mixed> $answers
     * @param array<string, string> $comments
     * @return array{sentiment: string, tags: array<int, string>, avg_5: ?float}
     */
    public function analyze(array $questions, array $answers, array $comments, bool $isCritical): array
    {
        $textParts = array_values(array_filter($comments, fn ($v) => is_string($v) && trim($v) !== ''));
        $sum5 = 0.0;
        $count5 = 0;

        foreach ($questions as $q) {
            $val = $answers[$q['id']] ?? null;
            if ($q['type'] === 'text' && is_string($val) && trim($val) !== '') {
                $textParts[] = $val;
            } elseif (is_int($val)) {
                if (isset($q['icons']) || isset($q['stars']) || ($q['editorType'] ?? null) === 'stars') {
                    $sum5 += $val;
                    $count5++;
                } elseif ($q['type'] === 'single' && ($q['choices'] ?? []) === range(1, 10)) {
                    $sum5 += ($val / 2);
                    $count5++;
                }
            }
        }

        $avg5 = $count5 > 0 ? round($sum5 / $count5, 2) : null;
        $corpus = mb_strtolower(implode(' ', $textParts));
        $tags = [];

        if ($corpus !== '') {
            foreach (self::THEME_KEYWORDS as $theme => $keywords) {
                foreach ($keywords as $kw) {
                    if (str_contains($corpus, $kw)) {
                        $tags[] = $theme;
                        break;
                    }
                }
            }
        }

        if ($isCritical || ($avg5 !== null && $avg5 <= 2.5)) {
            $sentiment = 'negative';
        } elseif ($avg5 !== null && $avg5 >= 4.0) {
            $sentiment = 'positive';
        } else {
            $sentiment = 'neutral';
        }

        return [
            'sentiment' => $sentiment,
            'tags' => array_values(array_unique($tags)),
            'avg_5' => $avg5,
        ];
    }
}
