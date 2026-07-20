// Post-race results: final position, times, leaderboard, stars and unlocks.

import { formatMs } from './HUD.js';
import { SaveManager } from '../game/SaveManager.js';
import {
  STARS_BY_POSITION, KART_COLORS, KART_WHEELS, KART_SPOILERS, KART_TRAILS, DIFFICULTIES
} from '../characters/RacerData.js';

export class ResultsScreen {
  constructor(root, callbacks) {
    this.callbacks = callbacks;
    this.el = document.createElement('div');
    this.el.id = 'results-screen';
    root.appendChild(this.el);
  }

  show(race, trackDef) {
    const player = race.playerKart;
    const standings = race.finalStandings();
    const pos = player.position;
    const total = race.karts.length;

    // Stars earned.
    let stars;
    if (race.mode === 'timetrial') {
      stars = player.bestLapMs ? (SaveManager.recordLap(trackDef.id, player.bestLapMs) ? 3 : 1) : 0;
    } else {
      stars = STARS_BY_POSITION[Math.min(pos, 8) - 1] || 1;
      if (player.bestLapMs) SaveManager.recordLap(trackDef.id, player.bestLapMs);
    }
    if (player.finishTimeMs && race.mode === 'race') SaveManager.recordTotal(trackDef.id, player.finishTimeMs);

    const before = SaveManager.progress.stars;
    SaveManager.addStars(stars);
    SaveManager.data.progress.racesFinished++;
    if (pos === 1 && race.mode !== 'timetrial') SaveManager.data.progress.wins++;
    SaveManager.save();
    const after = SaveManager.progress.stars;

    // Newly crossed unlocks.
    const unlockables = [
      ...KART_COLORS.map(x => ({ ...x, kind: 'kart color' })),
      ...KART_WHEELS.map(x => ({ ...x, kind: 'wheels' })),
      ...KART_SPOILERS.map(x => ({ ...x, kind: 'spoiler' })),
      ...KART_TRAILS.map(x => ({ ...x, kind: 'boost trail' })),
      ...DIFFICULTIES.map(x => ({ ...x, kind: 'difficulty' }))
    ];
    const unlocked = unlockables.filter(u => (u.stars || 0) > before && (u.stars || 0) <= after);

    const suffix = ['st', 'nd', 'rd'][pos - 1] || 'th';
    const title =
      race.mode === 'timetrial' ? 'Time Trial Complete' :
      player.eliminatedStop ? 'Eliminated!' :
      pos === 1 ? 'Victory!' : `${pos}${suffix} Place`;

    let rows = '';
    standings.forEach((kart, i) => {
      const time = race.mode === 'energyrush'
        ? `⚡ ${kart.boltsCollected || 0}`
        : kart.eliminatedStop ? 'OUT'
        : kart.finishTimeMs ? formatMs(kart.finishTimeMs) : '—';
      rows += `<tr class="${kart.isPlayer ? 'player' : ''}">
        <td class="pos">${i + 1}</td>
        <td>${kart.name}${kart.isPlayer ? ' (You)' : ''}</td>
        <td class="time">${time}</td>
        <td class="time">${kart.bestLapMs ? formatMs(kart.bestLapMs) : ''}</td>
      </tr>`;
    });

    const starStr =
      '<span class="earned">' + '★'.repeat(stars) + '</span>' +
      '<span class="empty">' + '★'.repeat(Math.max(0, 5 - stars)) + '</span>';

    this.el.innerHTML = `
      <div class="panel results-panel">
        <div class="results-title">${title}</div>
        <div class="results-sub">${trackDef.name} · ${race.mode === 'timetrial' ? 'Time Trial' :
          race.mode === 'elimination' ? 'Elimination' :
          race.mode === 'energyrush' ? 'Energy Rush' : 'Standard Race'}</div>
        <div class="results-stars">${starStr}</div>
        <div style="font-size:14px;color:#ffd740;font-weight:900;">+${stars} stars · ${after} total</div>
        ${unlocked.map(u => `<div class="unlock-note">🎉 Unlocked: ${u.name} (${u.kind})</div>`).join('')}
        <div style="margin:10px 0;font-size:15px;">
          Total <b>${player.finishTimeMs ? formatMs(player.finishTimeMs) : '—'}</b>
          &nbsp;·&nbsp; Best lap <b>${formatMs(player.bestLapMs)}</b>
        </div>
        <table class="leaderboard"><tbody>${rows}</tbody></table>
        <div class="row">
          <button class="tt-btn small" data-act="again">Race Again</button>
          <button class="tt-btn small secondary" data-act="next">Next Track</button>
          <button class="tt-btn small tertiary" data-act="racer">Change Racer</button>
          <button class="tt-btn small ghost" data-act="menu">Main Menu</button>
        </div>
      </div>
    `;
    this.el.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => this.callbacks[btn.dataset.act]());
    });
    this.el.classList.add('visible');
  }

  hide() { this.el.classList.remove('visible'); }
  dispose() { this.el.remove(); }
}
