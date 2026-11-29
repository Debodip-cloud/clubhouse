using System.Data;
using Npgsql;

record ClubSession(Guid Id, string Title, string Description, string Topic, string Venue,
    DateTimeOffset StartsAt, int Capacity, int Available);

enum BookingStatus { Booked, Missing, Closed, Full }

sealed class BookingStore(NpgsqlDataSource database)
{
    public static readonly string[] Topics = ["Scratch", "Web development", "Robotics", "Python"];

    private const string SessionSelect = """
        SELECT s.id, s.title, s.description, s.topic, s.venue, s.starts_at, s.capacity,
               s.capacity - (SELECT count(*)::int FROM bookings b WHERE b.session_id = s.id)
        FROM sessions s
        """;

    public async Task InitializeAsync(bool seedDemo, CancellationToken ct)
    {
        var sql = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "schema.sql"), ct);
        await using var schema = database.CreateCommand(sql);
        await schema.ExecuteNonQueryAsync(ct);
        if (!seedDemo) return;

        var today = DateTimeOffset.UtcNow.Date;
        var sample = new[]
        {
            (101, "Build a game in Scratch", "Make a character move, collect stars and keep score in your own arcade game.", "Scratch", "Studio A", 2, 12),
            (102, "Make your first website", "Build a page from scratch with HTML and CSS, then publish a design of your own.", "Web development", "Studio B", 4, 1),
            (103, "Robots on the move", "Program a robot to navigate a maze and solve a series of challenges.", "Robotics", "Maker Space", 6, 8),
            (104, "Python puzzle lab", "Use loops and logic to solve puzzles and build a short text adventure.", "Python", "Studio A", 9, 10)
        };
        foreach (var (key, title, description, topic, venue, days, capacity) in sample)
        {
            var id = Guid.Parse($"00000000-0000-4000-8000-{key:D12}");
            var startsAt = new DateTimeOffset(today.AddDays(days).AddHours(16), TimeSpan.Zero);
            await InsertSessionAsync(new ClubSession(id, title, description, topic, venue, startsAt, capacity, capacity),
                ignoreExisting: true, ct);
        }
    }

    public async Task<IReadOnlyList<ClubSession>> ListAsync(CancellationToken ct)
    {
        await using var command = database.CreateCommand(
            SessionSelect + " WHERE s.starts_at > now() ORDER BY s.starts_at, s.id");
        await using var reader = await command.ExecuteReaderAsync(ct);
        var sessions = new List<ClubSession>();
        while (await reader.ReadAsync(ct)) sessions.Add(ReadSession(reader));
        return sessions;
    }

    public async Task<ClubSession?> GetAsync(Guid id, CancellationToken ct)
    {
        await using var command = database.CreateCommand(SessionSelect + " WHERE s.id = @id");
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? ReadSession(reader) : null;
    }

    public Task CreateSessionAsync(ClubSession session, CancellationToken ct) =>
        InsertSessionAsync(session, ignoreExisting: false, ct);

    private async Task InsertSessionAsync(ClubSession session, bool ignoreExisting, CancellationToken ct)
    {
        await using var command = database.CreateCommand("""
            INSERT INTO sessions (id, title, description, topic, venue, starts_at, capacity)
            VALUES (@id, @title, @description, @topic, @venue, @startsAt, @capacity)
            """ + (ignoreExisting ? " ON CONFLICT (id) DO NOTHING" : ""));
        command.Parameters.AddWithValue("id", session.Id);
        command.Parameters.AddWithValue("title", session.Title);
        command.Parameters.AddWithValue("description", session.Description);
        command.Parameters.AddWithValue("topic", session.Topic);
        command.Parameters.AddWithValue("venue", session.Venue);
        command.Parameters.AddWithValue("startsAt", session.StartsAt);
        command.Parameters.AddWithValue("capacity", session.Capacity);
        await command.ExecuteNonQueryAsync(ct);
    }

    public async Task<(BookingStatus Status, Guid Id)> BookAsync(Guid sessionId, CancellationToken ct)
    {
        await using var connection = await database.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        // Every booking and cancellation for this session takes the same lock.
        await using var locked = new NpgsqlCommand(
            "SELECT capacity FROM sessions WHERE id = @id FOR UPDATE", connection, transaction);
        locked.Parameters.AddWithValue("id", sessionId);
        if (await locked.ExecuteScalarAsync(ct) is not int capacity) return (BookingStatus.Missing, Guid.Empty);

        // Check the time and count in a new statement after acquiring the lock.
        await using var availability = new NpgsqlCommand("""
            SELECT CASE WHEN starts_at > clock_timestamp()
                THEN (SELECT count(*)::int FROM bookings WHERE session_id = @id)
                ELSE -1
            END FROM sessions WHERE id = @id
            """, connection, transaction);
        availability.Parameters.AddWithValue("id", sessionId);
        var booked = (int)(await availability.ExecuteScalarAsync(ct))!;
        if (booked < 0) return (BookingStatus.Closed, Guid.Empty);
        if (booked >= capacity) return (BookingStatus.Full, Guid.Empty);

        var bookingId = Guid.NewGuid();
        await using var insert = new NpgsqlCommand(
            "INSERT INTO bookings (id, session_id) VALUES (@booking, @session)", connection, transaction);
        insert.Parameters.AddWithValue("booking", bookingId);
        insert.Parameters.AddWithValue("session", sessionId);
        await insert.ExecuteNonQueryAsync(ct);
        await transaction.CommitAsync(ct);
        return (BookingStatus.Booked, bookingId);
    }

    public async Task CancelAsync(Guid sessionId, Guid bookingId, CancellationToken ct)
    {
        await using var connection = await database.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await using var locked = new NpgsqlCommand(
            "SELECT id FROM sessions WHERE id = @session FOR UPDATE", connection, transaction);
        locked.Parameters.AddWithValue("session", sessionId);
        await locked.ExecuteScalarAsync(ct);

        await using var delete = new NpgsqlCommand(
            "DELETE FROM bookings WHERE session_id = @session AND id = @booking", connection, transaction);
        delete.Parameters.AddWithValue("session", sessionId);
        delete.Parameters.AddWithValue("booking", bookingId);
        await delete.ExecuteNonQueryAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private static ClubSession ReadSession(NpgsqlDataReader reader) =>
        new(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetString(4),
            reader.GetFieldValue<DateTimeOffset>(5), reader.GetInt32(6), reader.GetInt32(7));
}
