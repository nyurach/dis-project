
INSERT INTO role (role_id, name) VALUES
    (1, 'student'),
    (2, 'teacher'),
    (3, 'administrator'),
    (4, 'it_staff')
ON CONFLICT (role_id) DO NOTHING;
