// pages/api/ai/analyze.js
// ─────────────────────────────────────────────────────────
// POST /api/ai/analyze        → run gains leak detection
// POST /api/ai/recalibrate    → run weekly AI recalibration
//
// Both are called from the frontend (or a cron job) weekly.
// ─────────────────────────────────────────────────────────

import { supabase, getUser } from '../../../lib/supabaseClient'
import { detectGainsLeaks, weeklyRecalibration } from '../../../lib/ai'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const user = await getUser(req)
  if (!user) return res.status(401).json({ error: 'Unauthorized' })

  const { action } = req.body

  // ─────────────────────────────────────────────────────
  // ACTION: gains_leak — analyze last 14 days
  // ─────────────────────────────────────────────────────
  if (action === 'gains_leak') {
    try {
      const { data: profile } = await supabase
        .from('profiles').select('*').eq('id', user.id).single()

      if (!profile) return res.status(404).json({ error: 'Profile not found' })

      // Fetch last 14 days of sessions
      const twoWeeksAgo = new Date()
      twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14)
      const since = twoWeeksAgo.toISOString().split('T')[0]

      const { data: sessions } = await supabase
        .from('workout_sessions')
        .select('*')
        .eq('user_id', user.id)
        .gte('session_date', since)
        .order('session_date', { ascending: false })

      const { data: checklists } = await supabase
        .from('daily_checklists')
        .select('checklist_date, completion_pct')
        .eq('user_id', user.id)
        .gte('checklist_date', since)

      const { data: mealLogs } = await supabase
        .from('meal_logs')
        .select('log_date, total_calories, total_protein_g, on_plan')
        .eq('user_id', user.id)
        .gte('log_date', since)
        .order('log_date', { ascending: false })

      if (!sessions?.length) {
        return res.status(400).json({ error: 'Not enough session data. Log at least 3 sessions first.' })
      }

      // Run AI analysis
      const analysis = await detectGainsLeaks(profile, sessions, checklists ?? [], mealLogs ?? [])

      // Save report
      const { data: report, error } = await supabase
        .from('gains_leak_reports')
        .insert({
          user_id: user.id,
          overall_risk: analysis.overall_risk,
          summary: analysis.summary,
          leaks: analysis.leaks,
          analysis_start_date: since,
          analysis_end_date: new Date().toISOString().split('T')[0],
          sessions_analyzed: sessions.length,
          checklists_analyzed: checklists?.length ?? 0,
        })
        .select()
        .single()

      if (error) throw new Error(error.message)

      return res.status(200).json({
        report,
        wins: analysis.wins,
        priority_action: analysis.priority_action,
        performance_score: analysis.performance_score,
      })

    } catch (err) {
      console.error('[FORGE] gains_leak error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  // ─────────────────────────────────────────────────────
  // ACTION: recalibrate — weekly plan adjustment
  // ─────────────────────────────────────────────────────
  if (action === 'recalibrate') {
    const { week_number } = req.body

    if (!week_number) return res.status(400).json({ error: 'week_number required' })

    try {
      const { data: profile } = await supabase
        .from('profiles').select('*').eq('id', user.id).single()

      // Fetch active workout plan
      const { data: plan } = await supabase
        .from('workout_plans')
        .select('*')
        .eq('id', profile.active_workout_plan_id)
        .single()

      if (!plan) return res.status(404).json({ error: 'No active workout plan found.' })

      // Fetch this week's sessions
      const weekStart = new Date()
      weekStart.setDate(weekStart.getDate() - 7)
      const since = weekStart.toISOString().split('T')[0]

      const { data: weekSessions } = await supabase
        .from('workout_sessions')
        .select('*')
        .eq('user_id', user.id)
        .gte('session_date', since)

      if (!weekSessions?.length) {
        return res.status(400).json({ error: 'No sessions found for this week.' })
      }

      // Run AI recalibration
      const recal = await weeklyRecalibration(profile, plan, weekSessions, week_number)

      // Save recalibration log
      const { data: log, error: logErr } = await supabase
        .from('recalibration_logs')
        .insert({
          user_id: user.id,
          week_number,
          performance_score: recal.performance_score,
          summary: recal.summary,
          changes: recal.changes,
          next_week_focus: recal.next_week_focus,
          updated_plan_snapshot: recal.next_week_plan,
        })
        .select()
        .single()

      if (logErr) throw new Error(logErr.message)

      // If deload recommended, flag it in the plan
      if (recal.deload_recommended) {
        await supabase
          .from('workout_plans')
          .update({ week_number: week_number + 1 })
          .eq('id', plan.id)
      } else {
        // Merge updated week into the plan
        if (recal.next_week_plan && Object.keys(recal.next_week_plan).length > 0) {
          const updatedPlanData = { ...plan.plan_data }
          if (updatedPlanData.weeks && updatedPlanData.weeks[week_number]) {
            updatedPlanData.weeks[week_number] = {
              ...updatedPlanData.weeks[week_number],
              ...recal.next_week_plan,
            }
          }
          await supabase
            .from('workout_plans')
            .update({ plan_data: updatedPlanData, week_number: week_number + 1 })
            .eq('id', plan.id)
        }
      }

      return res.status(200).json({
        log,
        changes: recal.changes,
        next_week_focus: recal.next_week_focus,
        deload_recommended: recal.deload_recommended,
        motivation_note: recal.motivation_note,
        adherence_pct: recal.adherence_pct,
      })

    } catch (err) {
      console.error('[FORGE] recalibrate error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  return res.status(400).json({ error: 'Invalid action. Use gains_leak or recalibrate.' })
}
