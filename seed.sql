INSERT INTO universities(name) VALUES ('Demo University');
INSERT INTO departments(name,university_id) VALUES ('Computer Science',1),('Mathematics',1);
INSERT INTO courses(name,department_id) VALUES ('B.Tech',1),('B.Sc',2);
INSERT INTO subjects(name,course_id,semester) VALUES ('Data structures',1,3),('Computer networks',1,5),('Calculus',2,1);
