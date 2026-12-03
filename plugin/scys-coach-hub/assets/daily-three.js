/* Optional practice. Answers and reflections live only in the current view. */
window.SCYSCreateDailyThree = function (root) {
  'use strict';

  const activities = [
    {
      id: 'bost',
      title: 'BOST decision',
      reminder: 'Scan for the Ball, Opposition, Space and Teammates (BOST).',
      situation: 'A teammate passes to you. A glance over your shoulder shows a defender closing from your left and open grass to your right.',
      prompt: 'Where will you take your first touch?',
      preferredChoice: 1,
      choices: [
        ['Stop the ball under your foot.', 'A stop gives the defender time to close. You already spotted space to your right. How could your first touch use it?'],
        ['Take the ball into the space on your right.', 'You saw the pressure early and used the space it left. Look again before your next action.'],
        ['Turn left towards the defender.', 'The defender is already closing that side. Check your shoulder as the pass travels and look for a route away from pressure.']
      ]
    },
    {
      id: 'two-v-two',
      title: '2v2 game scenario',
      situation: 'In Score & Move, two pitches each start with a 2v2. After a goal, the scorer joins the other pitch. The team with the extra player keeps crowding the ball.',
      prompt: 'What could you do at the next dribble-in?',
      preferredChoice: 0,
      choices: [
        ['Ask “Where could you move so the player on the ball can see you?” and restart.', 'That question gives the players something to look for. Let them play and see whether the extra player finds a passing lane.'],
        ['Call out every pass until they score.', 'That gives the decisions to the coach. Try one question at the restart, then watch who finds the free player.'],
        ['Take the extra player off to watch the pattern.', 'The extra player needs a turn solving the problem. Keep everyone playing and invite them to find space where they can receive.']
      ]
    },
    {
      id: 'one-v-one',
      title: '1v1 coaching reflection',
      situation: 'Picture a 1v1 Nanosoccer restart. The defender drops behind the retreat line and the attacker dribbles back in.',
      prompt: 'Which moment would you follow up with the player?',
      choices: [
        ['The attacker checked the defender’s position.', 'Ask “What did you see before you moved?” On the next restart, watch how the player uses that information.'],
        ['The attacker tried a turn and lost the ball.', 'Name the turn they tried. Ask “What might you try on the next go?” Give them another duel while the moment is fresh.'],
        ['The attacker had little time to look up.', 'Check that the defender has reached the retreat line. Restart the duel and watch what the attacker chooses with a little more time.']
      ]
    }
  ];

  function card(activity) {
    const options = activity.choices.map(([label], index) => `
      <label class="hub-option">
        <input type="radio" name="daily-${activity.id}" value="${index}">
        <span>${label}</span>
      </label>`).join('');

    return `<section class="hub-card" data-daily-activity="${activity.id}">
      <h2>${activity.title}</h2>
      ${activity.reminder ? `<p class="hub-small">${activity.reminder}</p>` : ''}
      <p>${activity.situation}</p>
      <fieldset class="hub-question">
        <legend>${activity.prompt}</legend>
        <div class="hub-options hub-daily-options">${options}</div>
      </fieldset>
      <div class="hub-daily-feedback" role="status" aria-atomic="true"></div>
      ${activity.id === 'one-v-one' ? `
        <label class="hub-daily-reflection">What will you look for on the player’s next turn? (optional)
          <textarea rows="3" maxlength="1000"></textarea>
        </label>` : ''}
    </section>`;
  }

  root.addEventListener('change', event => {
    const radio = event.target;
    const section = radio.closest('[data-daily-activity]');
    if (!section || !radio.matches('input[type=radio]')) return;
    const activity = activities.find(item => item.id === section.dataset.dailyActivity);
    const choice = Number(radio.value);
    const feedback = section.querySelector('.hub-daily-feedback');
    feedback.classList.add('hub-feedback');
    feedback.classList.toggle('hub-feedback-wrong', activity.preferredChoice !== undefined && choice !== activity.preferredChoice);
    feedback.textContent = activity.choices[choice][1];
  });

  return {
    page() {
      return `<div class="hub-heading"><div class="hub-header-text">
        <div class="hub-kicker">Optional practice</div>
        <h1 tabindex="-1">Daily 3</h1>
        <p class="hub-sub">Choose a response to get feedback. Your practice answers stay on this page.</p>
      </div></div><div class="hub-daily">${activities.map(card).join('')}</div>`;
    }
  };
};
