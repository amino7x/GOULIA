<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Avis vérifiés — {{ $establishment->name }}</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: {{ ($settings['theme'] ?? 'light') === 'dark' ? '#0b1220' : '#f6f4ef' }};
            color: {{ ($settings['theme'] ?? 'light') === 'dark' ? '#f8fafc' : '#0b1220' }};
            padding: 16px;
        }
        .header {
            display: flex; align-items: center; justify-content: space-between;
            margin-bottom: 14px; padding-bottom: 10px;
            border-bottom: 1px solid rgba(201, 164, 92, 0.25);
        }
        .brand { font-weight: 700; font-size: 15px; }
        .badge {
            font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px;
            background: rgba(201, 164, 92, 0.16); color: #9c7a32; border: 1px solid rgba(201, 164, 92, 0.45);
        }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
        .card {
            background: {{ ($settings['theme'] ?? 'light') === 'dark' ? '#141c2e' : '#ffffff' }};
            border: 1px solid rgba(201, 164, 92, 0.28);
            border-radius: 14px; padding: 14px;
            box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
            display: flex; flex-direction: column; justify-content: space-between; gap: 10px;
        }
        .stars { color: #c9a45c; font-size: 14px; letter-spacing: 1px; }
        .quote { font-size: 13px; line-height: 1.5; font-style: italic; opacity: 0.9; }
        .meta { display: flex; justify-content: space-between; align-items: center; font-size: 11px; opacity: 0.7; }
        .empty { text-align: center; padding: 32px; font-size: 13px; opacity: 0.65; }
    </style>
</head>
<body>
    <div class="header">
        <div class="brand">{{ $establishment->name }} — Avis clients vérifiés</div>
        <span class="badge">★ Satisfaction+</span>
    </div>

    @if($reviews->isEmpty())
        <div class="empty">Aucun avis mis en avant pour le moment.</div>
    @else
        <div class="grid">
            @foreach($reviews as $rev)
                <div class="card">
                    <div>
                        <div class="stars">{{ str_repeat('★', $rev['rating']) }}{{ str_repeat('☆', max(0, 5 - $rev['rating'])) }}</div>
                        <p class="quote" style="margin-top:8px;">« {{ $rev['text'] }} »</p>
                    </div>
                    <div class="meta">
                        <strong>{{ $rev['author'] }}</strong>
                        <span>{{ $rev['date'] }}</span>
                    </div>
                </div>
            @endforeach
        </div>
    @endif
</body>
</html>
