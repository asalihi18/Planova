/** Datenformate der Planova-API (siehe backend/app/schemas). */

export type Priority = 'high' | 'mid' | 'low'
export type TaskView = 'all' | 'today' | 'week' | 'overdue'
export type TaskStatus = 'open' | 'done' | 'all'

export interface CourseRef {
  id: string
  name: string
  short_name: string | null
  color: string
}

export type CourseStatus = 'active' | 'completed' | 'archived'

export interface Course extends CourseRef {
  lecturer: string | null
  kind: string | null
  semester: string | null
  ects: number | null
  status: CourseStatus
  exam_at: string | null
  exam_location: string | null
  target_grade: number | null
  grade: number | null
  position: number
  topics_total: number
  /** Themen mit Lernstand ≥ 2 */
  topics_understood: number
  open_tasks: number
  /** 0–100 */
  progress: number
}

/** 0 offen · 1 gelesen · 2 verstanden · 3 wiederholt */
export type Level = 0 | 1 | 2 | 3

export interface Topic {
  id: string
  course_id: string
  title: string
  level: Level
  position: number
  last_reviewed_at: string | null
}

export interface CourseDetail extends Course {
  topics: Topic[]
}

export interface WeakTopic extends Topic {
  course: CourseRef
}

export interface CourseInput {
  name: string
  short_name: string | null
  lecturer: string | null
  kind: string | null
  color: string
  semester: string | null
  ects: number | null
  exam_at: string | null
  exam_location: string | null
  target_grade: number | null
  status?: CourseStatus
  grade?: number | null
  topics?: string[]
}

export interface Subtask {
  id: string
  title: string
  done: boolean
  position: number
}

export interface Task {
  id: string
  title: string
  description: string | null
  due_at: string | null
  due_all_day: boolean
  priority: Priority
  course_id: string | null
  course: CourseRef | null
  topic_id: string | null
  effort_minutes: number | null
  tracked_minutes: number
  recurrence_rule: string | null
  remind_minutes_before: number | null
  /** Spalte „In Arbeit“ im Board */
  in_progress: boolean
  done: boolean
  done_at: string | null
  position: number
  created_at: string
  updated_at: string
  subtasks: Subtask[]
  subtasks_done: number
  subtasks_total: number
}

/** Spalten im Board */
export type TaskColumn = 'todo' | 'doing' | 'done'

export interface TaskCounts {
  all: number
  today: number
  week: number
  overdue: number
  high: number
}

export interface TaskInput {
  title: string
  description: string | null
  due_at: string | null
  due_all_day: boolean
  priority: Priority
  course_id: string | null
  effort_minutes: number | null
  recurrence_rule: string | null
  remind_minutes_before: number | null
  subtasks?: string[]
}

export interface TaskFilters {
  view: TaskView
  status?: TaskStatus
  priority?: Priority[]
  course_id?: string | null
  q?: string
}

export interface Profile {
  id: string
  display_name: string | null
  study_program: string | null
  semester_no: number | null
  ects_goal: number
  target_grade: number | null
  weekly_study_goal_minutes: number
  timezone: string
  /** Erinnerungen; null = aus */
  notify_events_minutes: number | null
  notify_deadlines_days: number | null
  /** „HH:MM:SS“ */
  notify_habits_at: string | null
}

export type ProfileInput = Partial<Omit<Profile, 'id'>>
