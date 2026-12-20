-- =============================================================================
-- supabase/seed.sql  (DEVELOPMENT ONLY – clearly labeled demo data)
-- Contains NO hardcoded user passwords. Run scripts/seed-demo-users.mjs
-- to create the 1 Super Admin, 2 Admins, 5 Instructors, 3 Mentors, and 30 Students.
-- =============================================================================

-- Default Organization
INSERT INTO public.organizations (id, name, slug)
VALUES ('11111111-1111-1111-1111-111111111111', 'KS-MA-JUNE-FIRST Academy', 'ks-ma-june-first')
ON CONFLICT (slug) DO NOTHING;

-- Three Main Learning Programs (dynamically loaded on the public landing page)
INSERT INTO public.programs (id, organization_id, slug, title, tier, tagline, description, duration_days, price_inr, highlights, is_published, sort_order)
VALUES
  (
    '22222222-2222-2222-2222-222222222201',
    '11111111-1111-1111-1111-111111111111',
    'foundation-level',
    'FOUNDATION LEVEL',
    'free',
    'Build strong fundamentals in aptitude, communication, Python, DSA, and AI.',
    'A structured 90-day free foundation track designed to take complete beginners to confident problem solvers.',
    90,
    0,
    '["Aptitude and Reasoning","Communication Skills","Python Fundamentals","Introduction to DSA","AI Fundamentals"]'::jsonb,
    TRUE,
    1
  ),
  (
    '22222222-2222-2222-2222-222222222202',
    '11111111-1111-1111-1111-111111111111',
    'intermediate-level',
    'INTERMEDIATE LEVEL',
    'premium',
    'Move from theory to real-world mini projects, databases, APIs, and Git.',
    'A hands-on 90-day engineering track focused on industry frameworks, database design, collaboration, and case studies.',
    90,
    14999,
    '["Hands-on Development","Real-World Mini Projects","Tools and Frameworks","Database and API Connectivity","Git and Collaboration","Industry Case Studies"]'::jsonb,
    TRUE,
    2
  ),
  (
    '22222222-2222-2222-2222-222222222203',
    '11111111-1111-1111-1111-111111111111',
    'advanced-level',
    'ADVANCED LEVEL',
    'premium',
    'Master system design, full-stack architecture, GenAI, cloud, and capstones.',
    'An intensive 90-day production track preparing learners for senior roles and entrepreneurial product launches.',
    90,
    29999,
    '["Advanced System Design","Full Stack Development","AI/ML and Generative AI","Microservices","Cloud and DevOps","Capstone Projects"]'::jsonb,
    TRUE,
    3
  )
ON CONFLICT (slug) DO NOTHING;

-- Courses mapped to programs
INSERT INTO public.courses (id, program_id, title, slug, description, duration_days, price_inr, enrollment_capacity, status)
VALUES
  ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222201', 'Foundation Core Track (90 Days)', 'foundation-core-track', 'Aptitude, communication, Python programming, DSA basics, and AI fundamentals.', 90, 0, 500, 'published'),
  ('33333333-3333-3333-3333-333333333302', '22222222-2222-2222-2222-222222222202', 'Applied Engineering & Projects', 'applied-engineering-projects', 'Full development workflows, APIs, SQL/Postgres, Git, and real case studies.', 90, 14999, 200, 'published'),
  ('33333333-3333-3333-3333-333333333303', '22222222-2222-2222-2222-222222222203', 'System Design, Full Stack & GenAI', 'system-design-fullstack-genai', 'Distributed systems, microservices, DevOps, AI/ML, and capstone deployment.', 90, 29999, 120, 'published')
ON CONFLICT (slug) DO NOTHING;

-- Modules for Foundation Core Track
INSERT INTO public.modules (id, course_id, title, description, learning_objectives, duration_hours, sort_order, status)
VALUES
  ('44444444-4444-4444-4444-444444444401', '33333333-3333-3333-3333-333333333301', 'Aptitude and Reasoning', 'Master quantitative aptitude, logical puzzles, and analytical reasoning.', '["Solve ratio & percentage problems","Crack seating & syllogism puzzles","Improve test speed"]'::jsonb, 20, 1, 'published'),
  ('44444444-4444-4444-4444-444444444402', '33333333-3333-3333-3333-333333333301', 'Communication Skills', 'Structured verbal, written, and technical presentation skills.', '["Write crisp technical emails","Present project demos clearly","Ace behavioral interviews"]'::jsonb, 15, 2, 'published'),
  ('44444444-4444-4444-4444-444444444403', '33333333-3333-3333-3333-333333333301', 'Python Fundamentals', 'Variables, control flow, nested conditionals, loops, functions, and OOP.', '["Write clean Python scripts","Debug nested if-else logic","Build CLI mini-apps"]'::jsonb, 30, 3, 'published'),
  ('44444444-4444-4444-4444-444444444404', '33333333-3333-3333-3333-333333333301', 'Introduction to DSA', 'Arrays, strings, hashing, recursion, and time complexity.', '["Analyze Big-O complexity","Solve array/string challenges","Understand recursion"]'::jsonb, 28, 4, 'published'),
  ('44444444-4444-4444-4444-444444444405', '33333333-3333-3333-3333-333333333301', 'AI Fundamentals', 'Core concepts of machine learning, LLMs, prompting, and AI ethics.', '["Explain supervised vs unsupervised ML","Write effective prompts","Evaluate AI outputs responsibly"]'::jsonb, 18, 5, 'published')
ON CONFLICT (id) DO NOTHING;

-- Sample Lessons for Python Fundamentals
INSERT INTO public.lessons (id, module_id, title, description, lesson_type, content_markdown, duration_minutes, is_required, sort_order, status)
VALUES
  ('55555555-5555-5555-5555-555555555501', '44444444-4444-4444-4444-444444444403', 'Python Setup & First Script', 'Installing Python 3, variables, data types, and I/O.', 'article', '# Welcome to Python\n\nLearn how to store values in variables, inspect types with `type()`, and format output using f-strings.', 25, TRUE, 1, 'published'),
  ('55555555-5555-5555-5555-555555555502', '44444444-4444-4444-4444-444444444403', 'Nested If-Else & Branching Logic', 'Avoiding common pitfalls in compound conditional logic.', 'video', 'Watch the walkthrough and practice 5 branching exercises.', 35, TRUE, 2, 'published'),
  ('55555555-5555-5555-5555-555555555503', '44444444-4444-4444-4444-444444444403', 'Loops, Lists & Comprehensions', 'For/while loops, slicing, and expressive list comprehensions.', 'article', '# Iteration in Python\n\nPractice iterating with `enumerate()`, `zip()`, and list comprehensions for clean, readable code.', 40, TRUE, 3, 'published')
ON CONFLICT (id) DO NOTHING;

-- Sample Batch
INSERT INTO public.batches (id, course_id, name, code, start_date, end_date, capacity, status)
VALUES ('66666666-6666-6666-6666-666666666601', '33333333-3333-3333-3333-333333333301', 'June First Cohort 2026', 'KS-MA-JUN26-A', CURRENT_DATE - INTERVAL '14 days', CURRENT_DATE + INTERVAL '76 days', 100, 'active')
ON CONFLICT (code) DO NOTHING;

-- Question Bank Categories & Sample Questions
INSERT INTO public.question_bank_categories (id, name, slug, description)
VALUES
  ('77777777-7777-7777-7777-777777777701', 'Python Programming', 'python-programming', 'Core Python syntax, control flow, and data structures'),
  ('77777777-7777-7777-7777-777777777702', 'Logical Reasoning', 'logical-reasoning', 'Analytical and deductive reasoning problems'),
  ('77777777-7777-7777-7777-777777777703', 'Data Structures', 'data-structures', 'Arrays, strings, hashing, and complexity')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.questions (id, category_id, module_id, subject, topic, question_type, prompt, code_snippet, difficulty, default_marks, default_negative_marks, explanation, is_active)
VALUES
  ('88888888-8888-8888-8888-888888888801', '77777777-7777-7777-7777-777777777701', '44444444-4444-4444-4444-444444444403', 'Python', 'Nested If-Else', 'code_output', 'What will be printed by the following Python snippet?', E'x = 12\nif x > 10:\n    if x % 3 == 0:\n        print("A")\n    else:\n        print("B")\nelse:\n    print("C")', 'easy', 2, 0.5, 'x is 12 (> 10) and 12 % 3 == 0, so it prints A.', TRUE),
  ('88888888-8888-8888-8888-888888888802', '77777777-7777-7777-7777-777777777703', '44444444-4444-4444-4444-444444444404', 'DSA', 'Arrays Basics', 'single_mcq', 'What is the average time complexity of accessing an element by index in an array?', NULL, 'easy', 2, 0.5, 'Arrays support constant-time O(1) random access via contiguous memory addressing.', TRUE),
  ('88888888-8888-8888-8888-888888888803', '77777777-7777-7777-7777-777777777702', '44444444-4444-4444-4444-444444444401', 'Aptitude', 'Logical Reasoning', 'true_false', 'If all A are B, and all B are C, then it logically follows that all A are C.', NULL, 'easy', 1, 0, 'Transitivity of universal affirmative statements guarantees all A are C.', TRUE),
  ('88888888-8888-8888-8888-888888888804', '77777777-7777-7777-7777-777777777701', '44444444-4444-4444-4444-444444444403', 'Python', 'Python Fundamentals', 'multi_mcq', 'Which of the following data types are IMMUTABLE in Python? (Select all that apply)', NULL, 'medium', 4, 1, 'tuple and str are immutable; list and dict are mutable.', TRUE),
  ('88888888-8888-8888-8888-888888888805', '77777777-7777-7777-7777-777777777701', '44444444-4444-4444-4444-444444444403', 'Python', 'Python Fundamentals', 'short_answer', 'Explain in 2–3 sentences the difference between a Python list and a tuple, and when you would prefer a tuple.', NULL, 'medium', 5, 0, 'Lists are mutable sequences suited for dynamic data; tuples are immutable, hashable (when elements are hashable), and ideal for fixed records or dict keys.', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.question_options (id, question_id, option_text, is_correct, sort_order) VALUES
  ('88888888-0001-0000-0000-000000000001', '88888888-8888-8888-8888-888888888801', 'A', TRUE, 1),
  ('88888888-0001-0000-0000-000000000002', '88888888-8888-8888-8888-888888888801', 'B', FALSE, 2),
  ('88888888-0001-0000-0000-000000000003', '88888888-8888-8888-8888-888888888801', 'C', FALSE, 3),
  ('88888888-0001-0000-0000-000000000004', '88888888-8888-8888-8888-888888888801', 'Error', FALSE, 4),
  ('88888888-0002-0000-0000-000000000001', '88888888-8888-8888-8888-888888888802', 'O(1)', TRUE, 1),
  ('88888888-0002-0000-0000-000000000002', '88888888-8888-8888-8888-888888888802', 'O(log n)', FALSE, 2),
  ('88888888-0002-0000-0000-000000000003', '88888888-8888-8888-8888-888888888802', 'O(n)', FALSE, 3),
  ('88888888-0002-0000-0000-000000000004', '88888888-8888-8888-8888-888888888802', 'O(n log n)', FALSE, 4),
  ('88888888-0003-0000-0000-000000000001', '88888888-8888-8888-8888-888888888803', 'True', TRUE, 1),
  ('88888888-0003-0000-0000-000000000002', '88888888-8888-8888-8888-888888888803', 'False', FALSE, 2),
  ('88888888-0004-0000-0000-000000000001', '88888888-8888-8888-8888-888888888804', 'tuple', TRUE, 1),
  ('88888888-0004-0000-0000-000000000002', '88888888-8888-8888-8888-888888888804', 'str', TRUE, 2),
  ('88888888-0004-0000-0000-000000000003', '88888888-8888-8888-8888-888888888804', 'list', FALSE, 3),
  ('88888888-0004-0000-0000-000000000004', '88888888-8888-8888-8888-888888888804', 'dict', FALSE, 4)
ON CONFLICT (id) DO NOTHING;

-- Sample Published Exam
INSERT INTO public.exams (id, course_id, module_id, batch_id, title, description, instructions, exam_type, total_marks, passing_marks, duration_minutes, randomize_questions, randomize_options, negative_marking_enabled, max_attempts, show_results_immediately, status)
VALUES (
  '99999999-9999-9999-9999-999999999901',
  '33333333-3333-3333-3333-333333333301',
  '44444444-4444-4444-4444-444444444403',
  '66666666-6666-6666-6666-666666666601',
  'Weekly Assessment – Python & Reasoning Basics',
  'Timed diagnostic covering nested conditionals, arrays, and logical reasoning.',
  'Read each question carefully. Answers autosave automatically. Do not refresh unnecessarily; your timer runs on the server.',
  'weekly_test',
  9,
  5,
  20,
  TRUE,
  TRUE,
  TRUE,
  2,
  TRUE,
  'published'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.exam_questions (exam_id, question_id, marks, negative_marks, sort_order) VALUES
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888801', 2, 0.5, 1),
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888802', 2, 0.5, 2),
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888803', 1, 0, 3),
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888804', 4, 1, 4)
ON CONFLICT (exam_id, question_id) DO NOTHING;

-- Sample Coding Problem with Public + Hidden Test Cases
INSERT INTO public.coding_problems (id, course_id, module_id, title, slug, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, tags, starter_code, is_published)
VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01',
  '33333333-3333-3333-3333-333333333301',
  '44444444-4444-4444-4444-444444444404',
  'Sum of Even Numbers in Array',
  'sum-of-even-numbers',
  'Given an integer N followed by N space-separated integers, output the sum of all even integers.',
  'First line: integer N. Second line: N space-separated integers.',
  'A single integer representing the sum of even values.',
  '1 <= N <= 10^5, -10^6 <= A[i] <= 10^6',
  E'5\n1 2 3 4 5',
  '6',
  'The even numbers are 2 and 4; their sum is 6.',
  'easy',
  25,
  ARRAY['arrays', 'loops', 'python'],
  '{
    "python": "n = int(input().strip())\narr = list(map(int, input().split()))\n# Write your solution\n",
    "javascript": "const fs = require(\"fs\");\nconst tokens = fs.readFileSync(0, \"utf8\").trim().split(/\\s+/).map(Number);\n// Write your solution\n",
    "cpp": "#include <iostream>\nusing namespace std;\nint main() {\n  // Write your solution\n  return 0;\n}\n",
    "c": "#include <stdio.h>\nint main() {\n  // Write your solution\n  return 0;\n}\n",
    "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    // Write your solution\n  }\n}\n"
  }'::jsonb,
  TRUE
) ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.coding_test_cases (id, problem_id, input_data, expected_output, is_hidden, weight, sort_order) VALUES
  ('bbbbbbbb-0001-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', E'5\n1 2 3 4 5\n', '6', FALSE, 1, 1),
  ('bbbbbbbb-0001-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', E'4\n1 3 5 7\n', '0', TRUE, 2, 2),
  ('bbbbbbbb-0001-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', E'6\n-4 2 0 10 -1 3\n', '8', TRUE, 2, 3)
ON CONFLICT (id) DO NOTHING;

-- Sample Assignment
INSERT INTO public.assignments (id, course_id, module_id, batch_id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_coding, status)
VALUES (
  'cccccccc-cccc-cccc-cccc-cccccccccc01',
  '33333333-3333-3333-3333-333333333301',
  '44444444-4444-4444-4444-444444444403',
  '66666666-6666-6666-6666-666666666601',
  'Python Mini-Project: Student Grade Calculator',
  'Build a command-line grade calculator in Python that accepts marks for 5 subjects, validates inputs (0–100), handles edge cases using nested conditionals, and prints total, percentage, and letter grade. Submit either your code or a PDF report.',
  NOW() + INTERVAL '7 days',
  50,
  TRUE,
  TRUE,
  TRUE,
  'published'
) ON CONFLICT (id) DO NOTHING;

-- Sample Practice Set
INSERT INTO public.practice_sets (id, title, slug, category, description, difficulty, is_daily_challenge, challenge_date, time_limit_minutes, question_ids, is_published)
VALUES (
  'dddddddd-dddd-dddd-dddd-dddddddddd01',
  'Daily Warmup: Python & Logic Sprint',
  'daily-python-logic-sprint',
  'Python',
  'A quick 10-minute practice set to keep your streak alive.',
  'easy',
  TRUE,
  CURRENT_DATE,
  10,
  ARRAY[
    '88888888-8888-8888-8888-888888888801'::uuid,
    '88888888-8888-8888-8888-888888888802'::uuid,
    '88888888-8888-8888-8888-888888888803'::uuid
  ],
  TRUE
) ON CONFLICT (slug) DO NOTHING;
