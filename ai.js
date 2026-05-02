// lib/ai.js
// ─────────────────────────────────────────────────────────
// All Claude API calls live here.
// Each function takes user profile/logs and returns structured JSON.
// ─────────────────────────────────────────────────────────

const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages'
const MODEL = 'claude-sonnet-4-20250514'

// ─── Core fetch wrapper ───────────────────────────────────
async function callClaude(systemPrompt, userPrompt, maxTokens = 4000) {
  const res = await fetch(CLAUDE_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Claude API error ${res.status}: ${err}`)
  }

  const data = await res.json()
  const text = data.content?.[0]?.text ?? ''

  // Strip markdown code fences if present
  const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()

  try {
    return JSON.parse(clean)
  } catch {
    throw new Error(`AI returned invalid JSON: ${clean.slice(0, 200)}`)
  }
}

// ═══════════════════════════════════════════════════════════
// 1. GENERATE WORKOUT PLAN
// Takes user profile → returns 8-week structured plan
// ═══════════════════════════════════════════════════════════
export async function generateWorkoutPlan(profile) {
  const system = `You are an elite strength & conditioning coach with 20 years of experience in both powerlifting and calisthenics. You design hyper-personalized training programs grounded in exercise science — periodization, progressive overload, RPE management, and recovery optimization.

CRITICAL: Respond ONLY with valid JSON. No preamble, no explanation, no markdown. Just the JSON object.`

  const user = `Design a complete 8-week training program for this athlete.

ATHLETE PROFILE:
${JSON.stringify(profile, null, 2)}

Return this exact JSON structure:
{
  "split_name": "string (e.g. Upper Lower, PPL, Full Body)",
  "split_rationale": "string — 2-3 sentences why this split suits this athlete",
  "weeks": [
    {
      "week": 1,
      "focus": "string (e.g. Technique & Base Volume)",
      "intensity_pct": 70,
      "volume_note": "string",
      "days": [
        {
          "day": "Monday",
          "rest_day": false,
          "session_focus": "string (e.g. Push — Chest, Shoulders, Triceps)",
          "warmup": ["string", "string"],
          "exercises": [
            {
              "order": 1,
              "name": "string",
              "category": "compound|isolation|cardio|mobility",
              "sets": 4,
              "reps": "6-8",
              "rest_secs": 120,
              "rpe_target": 7.5,
              "weight_guidance": "string (e.g. 75% of 1RM, bodyweight, RPE 7)",
              "progression_rule": "string (when and how to add load/reps)",
              "coaching_cue": "string — one key technique tip",
              "alternative": "string — substitute if equipment unavailable"
            }
          ],
          "cooldown": ["string"],
          "session_notes": "string"
        }
      ]
    }
  ],
  "progression_scheme": {
    "type": "string (linear|undulating|block)",
    "weekly_load_increase_pct": 2.5,
    "deload_week": 8,
    "deload_volume_pct": 60,
    "notes": "string"
  },
  "key_lifts_to_track": ["string"],
  "ai_reasoning": "string — 3-4 sentences explaining the overall programming philosophy for this athlete"
}`

  return callClaude(system, user, 6000)
}

// ═══════════════════════════════════════════════════════════
// 2. GENERATE MEAL PLAN
// Takes user profile → returns full weekly meal plan with macros
// ═══════════════════════════════════════════════════════════
export async function generateMealPlan(profile, workoutDays = []) {
  const system = `You are a certified sports nutritionist and registered dietitian specializing in body recomposition and performance nutrition. You create practical, culturally-appropriate meal plans that maximize muscle protein synthesis, energy availability, and recovery.

CRITICAL: Respond ONLY with valid JSON. No preamble, no explanation, no markdown. Just the JSON object.`

  const user = `Create a personalized weekly meal plan for this athlete.

ATHLETE PROFILE:
${JSON.stringify(profile, null, 2)}

TRAINING DAYS THIS WEEK: ${workoutDays.join(', ') || 'Monday, Wednesday, Friday'}

Calculate TDEE using Mifflin-St Jeor, then adjust for goal. Apply calorie cycling: training days get +15%, rest days get -10%.

Return this exact JSON structure:
{
  "tdee_calories": 2800,
  "goal_calories": 3100,
  "training_day_calories": 3265,
  "rest_day_calories": 2790,
  "macro_targets": {
    "protein_g": 180,
    "carbs_g": 350,
    "fats_g": 90,
    "protein_per_kg": 2.2
  },
  "hydration_target_l": 3.5,
  "macro_rationale": "string",
  "days": [
    {
      "day": "Monday",
      "is_training_day": true,
      "day_calories": 3265,
      "day_macros": { "protein_g": 190, "carbs_g": 390, "fats_g": 95 },
      "meals": [
        {
          "meal_name": "Breakfast",
          "time_window": "7:00 – 8:00 AM",
          "meal_purpose": "string (e.g. Break fast, replenish glycogen)",
          "foods": [
            {
              "name": "string",
              "quantity": "string (e.g. 80g, 2 large, 1 cup)",
              "calories": 300,
              "protein_g": 12,
              "carbs_g": 52,
              "fats_g": 6,
              "prep_note": "string — quick prep tip"
            }
          ],
          "meal_macros": { "calories": 650, "protein_g": 35, "carbs_g": 75, "fats_g": 18 },
          "budget_inr": 80,
          "swap_option": "string — budget/veg alternative"
        }
      ]
    }
  ],
  "supplement_stack": [
    {
      "name": "Creatine Monohydrate",
      "dose": "5g daily",
      "timing": "Post-workout or with any meal",
      "priority": "essential|beneficial|optional",
      "reason": "string"
    }
  ],
  "nutrition_rules": ["string — 5 non-negotiable rules for this athlete"],
  "ai_reasoning": "string — explain the nutritional approach for this specific profile"
}`

  return callClaude(system, user, 5000)
}

// ═══════════════════════════════════════════════════════════
// 3. GENERATE DAILY CHECKLIST
// Returns a personalized checklist for today based on profile
// ═══════════════════════════════════════════════════════════
export async function generateDailyChecklist(profile, isTrainingDay = true) {
  const system = `You are a performance coach creating a daily protocol checklist. Make it specific and actionable — not generic advice. Tailor every item to the athlete's profile.

CRITICAL: Respond ONLY with valid JSON. No preamble, no markdown.`

  const user = `Create today's operational checklist for this athlete.

PROFILE SUMMARY:
- Goal: ${profile.primary_goal}
- Modality: ${profile.training_modality}
- Weight: ${profile.weight_kg}kg
- Sleep avg: ${profile.sleep_hours_avg}h
- Training day today: ${isTrainingDay}
- Diet type: ${profile.diet_type}
- Stress level: ${profile.stress_level}/10

Return this JSON:
{
  "day_type": "training|rest|deload",
  "readiness_check": {
    "question": "string — a morning readiness question",
    "options": ["string", "string", "string"]
  },
  "items": [
    {
      "id": "unique_string_id",
      "category": "hydration|nutrition|training|recovery|sleep|mindset",
      "label": "string — specific actionable task",
      "detail": "string — why this matters for this athlete",
      "time_of_day": "morning|pre_workout|workout|post_workout|evening|anytime",
      "priority": "essential|important|bonus",
      "completed": false,
      "completed_at": null
    }
  ],
  "daily_focus": "string — one sentence what today is really about",
  "avoid_today": ["string — specific things to avoid based on their profile"]
}`

  return callClaude(system, user, 2000)
}

// ═══════════════════════════════════════════════════════════
// 4. GAINS LEAK DETECTOR
// Analyzes 14 days of logs → identifies what's hurting gains
// ═══════════════════════════════════════════════════════════
export async function detectGainsLeaks(profile, sessions, checklists, mealLogs) {
  const system = `You are a data-driven performance analyst. You analyze training logs, nutrition data, and lifestyle metrics to identify specific patterns that are limiting an athlete's progress. Be precise — cite actual numbers from the data. Do not make generic observations.

CRITICAL: Respond ONLY with valid JSON. No preamble, no markdown.`

  const user = `Analyze this athlete's last 14 days of data and identify gains leaks.

ATHLETE PROFILE:
${JSON.stringify({ goal: profile.primary_goal, weight: profile.weight_kg, experience: profile.experience_level }, null, 2)}

WORKOUT SESSIONS (${sessions.length} sessions):
${JSON.stringify(sessions.map(s => ({
  date: s.session_date,
  completed: s.completed,
  rpe: s.rpe_avg,
  energy: s.energy_level,
  sleep: s.sleep_last_night,
  stress: s.stress_today,
  pre_meal: s.pre_workout_meal,
  duration: s.duration_mins
})), null, 2)}

CHECKLIST COMPLETION (last 14 days):
${JSON.stringify(checklists.map(c => ({
  date: c.checklist_date,
  completion_pct: c.completion_pct
})), null, 2)}

MEAL LOG SUMMARY (last 7 days):
${JSON.stringify(mealLogs.map(m => ({
  date: m.log_date,
  calories: m.total_calories,
  protein_g: m.total_protein_g,
  on_plan: m.on_plan
})), null, 2)}

Return this JSON:
{
  "overall_risk": "high|medium|low|none",
  "performance_score": 7,
  "summary": "string — 2-3 sentence executive summary of what's happening",
  "leaks": [
    {
      "rank": 1,
      "pattern": "string — specific pattern observed",
      "severity": "high|medium|low",
      "frequency": "string — how often (e.g. 5 out of 7 training days)",
      "impact": "string — specific physiological impact on their goal",
      "data_evidence": ["string — specific data point", "string"],
      "fix": "string — specific, actionable corrective protocol",
      "time_to_fix": "string (e.g. 1 week, 48 hours)"
    }
  ],
  "wins": ["string — positive patterns to reinforce"],
  "priority_action": "string — the single most important thing to fix this week"
}`

  return callClaude(system, user, 3000)
}

// ═══════════════════════════════════════════════════════════
// 5. WEEKLY RECALIBRATION
// Reviews week's performance → adjusts the plan
// ═══════════════════════════════════════════════════════════
export async function weeklyRecalibration(profile, currentPlan, weekSessions, weekNumber) {
  const system = `You are an adaptive periodization coach. You review an athlete's weekly training data and make precise evidence-based adjustments to their program. Every change must be justified by data.

CRITICAL: Respond ONLY with valid JSON. No preamble, no markdown.`

  const user = `Review week ${weekNumber} and generate next week's adjustments.

ATHLETE:
${JSON.stringify({ goal: profile.primary_goal, experience: profile.experience_level, weight: profile.weight_kg }, null, 2)}

CURRENT PLAN WEEK ${weekNumber} SUMMARY:
${JSON.stringify(currentPlan?.plan_data?.weeks?.[weekNumber - 1] ?? {}, null, 2)}

ACTUAL SESSIONS THIS WEEK:
${JSON.stringify(weekSessions.map(s => ({
  day: s.day_label,
  completed: s.completed,
  rpe_avg: s.rpe_avg,
  energy: s.energy_level,
  sleep: s.sleep_last_night,
  exercises: s.exercises
})), null, 2)}

Return this JSON:
{
  "week_reviewed": ${weekNumber},
  "performance_score": 8,
  "summary": "string — what happened this week",
  "adherence_pct": 85,
  "changes": [
    {
      "type": "volume|intensity|exercise_swap|recovery|nutrition|rest",
      "exercise": "string or null",
      "old_value": "string",
      "new_value": "string",
      "description": "string",
      "reason": "string — specific data that justifies this change"
    }
  ],
  "next_week_focus": "string — the theme for next week",
  "deload_recommended": false,
  "deload_reason": "string or null",
  "motivation_note": "string — one personalized motivational insight based on their data",
  "next_week_plan": {}
}`

  return callClaude(system, user, 4000)
}
