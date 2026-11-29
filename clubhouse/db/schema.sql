CREATE TABLE IF NOT EXISTS sessions (
    id uuid PRIMARY KEY,
    title text NOT NULL,
    description text NOT NULL,
    topic text NOT NULL CHECK (topic IN ('Scratch', 'Web development', 'Robotics', 'Python')),
    venue text NOT NULL,
    starts_at timestamptz NOT NULL,
    capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 100)
);

CREATE TABLE IF NOT EXISTS bookings (
    id uuid PRIMARY KEY,
    session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS bookings_session_id_idx ON bookings(session_id);
