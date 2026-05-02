// pages/api/ai/generate-plan.js
// ─────────────────────────────────────────────────────────
// POST /api/ai/generate-plan
// Generates a full 8-week workout + meal plan for the user.
// Called once after onboarding is complete.
// ─────────────────────────────────────────────────────────

import { supabase, getUser } from '../../../lib/supabaseClient'
import { generateWorkoutPlan, generateMealPlan } from '../../../lib/ai'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // 1. Authenticate
  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorized' })

  try {
    // 2. Fetch user profile
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    if (profileError || !profile) {
      return res.status(404).json({ error: 'Profile not found. Complete onboarding first.' })
    }

    if (!profile.onboarding_complete) {
      return res.status(400).json({ error: 'Onboarding not complete.' })
    }

    // 3. Generate workout plan via AI
    console.log(`[FORGE] Generating workout plan for user ${user.id}`)
    const workoutData = await generateWorkoutPlan(profile)

    // 4. Save workout plan to DB
    const { data: workoutPlan, error: wpError } = await supabase
      .from('workout_plans')
      .insert({
        user_id: user.id,
        plan_data: workoutData,
        ai_reasoning: workoutData.ai_reasoning,
        total_weeks: workoutData.weeks?.length ?? 8,
        status: 'active',
      })
      .select()
      .single()

    if (wpError) throw new Error(`Failed to save workout plan: ${wpError.message}`)

    // 5. Figure out which days are training days (for meal plan)
    const trainingDays = []
    const week1 = workoutData.weeks?.[0]?.days ?? []
    week1.forEach(d => { if (!d.rest_day) trainingDays.push(d.day) })

    // 6. Generate meal plan via AI
    console.log(`[FORGE] Generating meal plan for user ${user.id}`)
    const mealData = await generateMealPlan(profile, trainingDays)

    // 7. Save meal plan to DB
    const { data: mealPlan, error: mpError } = await supabase
      .from('meal_plans')
      .insert({
        user_id: user.id,
        plan_data: mealData,
        calories_target: mealData.goal_calories,
        protein_g: mealData.macro_targets?.protein_g,
        carbs_g: mealData.macro_targets?.carbs_g,
        fats_g: mealData.macro_targets?.fats_g,
        training_day_calories: mealData.training_day_calories,
        rest_day_calories: mealData.rest_day_calories,
        status: 'active',
      })
      .select()
      .single()

    if (mpError) throw new Error(`Failed to save meal plan: ${mpError.message}`)

    // 8. Link both plans to user profile
    await supabase
      .from('profiles')
      .update({
        active_workout_plan_id: workoutPlan.id,
        active_meal_plan_id: mealPlan.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)

    // 9. Return success
    return res.status(200).json({
      success: true,
      workout_plan: workoutPlan,
      meal_plan: mealPlan,
      message: 'Your FORGE protocol has been generated.',
    })

  } catch (err) {
    console.error('[FORGE] generate-plan error:', err)
    return res.status(500).json({ error: err.message || 'Plan generation failed.' })
  }
}
