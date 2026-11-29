using System.Security.Cryptography;
using System.Text;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
var connection = builder.Configuration.GetConnectionString("Clubhouse")
    ?? throw new InvalidOperationException("Set ConnectionStrings__Clubhouse.");
var staffCode = builder.Configuration["StaffCode"]
    ?? throw new InvalidOperationException("Set StaffCode.");
if (string.IsNullOrWhiteSpace(staffCode))
    throw new InvalidOperationException("StaffCode must have a value.");

builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connection));
builder.Services.AddSingleton<BookingStore>();

var app = builder.Build();
var store = app.Services.GetRequiredService<BookingStore>();
await store.InitializeAsync(builder.Configuration.GetValue<bool>("SeedDemo"), app.Lifetime.ApplicationStopping);

var api = app.MapGroup("/api");
api.MapGet("/sessions", async (BookingStore store, CancellationToken ct) =>
    Results.Ok(await store.ListAsync(ct)));

api.MapPost("/sessions", async (NewSession input, HttpRequest request, BookingStore store, CancellationToken ct) =>
{
    if (!CodeMatches(request, staffCode)) return Results.Unauthorized();

    var title = input.Title?.Trim() ?? "";
    var description = input.Description?.Trim() ?? "";
    var venue = input.Venue?.Trim() ?? "";
    var topic = input.Topic ?? "";
    if (title.Length is < 1 or > 70 || description.Length is < 1 or > 240 ||
        venue.Length is < 1 or > 70 || input.Capacity is < 1 or > 100 ||
        input.StartsAt <= DateTimeOffset.UtcNow || !BookingStore.Topics.Contains(topic))
        return Results.BadRequest(new { message = "Enter a title, description, venue, future start time, valid topic and capacity of 1–100." });

    var session = new ClubSession(Guid.NewGuid(), title, description, topic, venue,
        input.StartsAt.ToUniversalTime(), input.Capacity, input.Capacity);
    await store.CreateSessionAsync(session, ct);
    return Results.Created($"/api/sessions/{session.Id}", session);
});

api.MapGet("/sessions/{id:guid}", async (Guid id, BookingStore store, CancellationToken ct) =>
    await store.GetAsync(id, ct) is { } session
        ? Results.Ok(session)
        : Results.NotFound(new { message = "Session not found." }));

api.MapPost("/sessions/{id:guid}/bookings", async (Guid id, BookingStore store, CancellationToken ct) =>
{
    var result = await store.BookAsync(id, ct);
    return result.Status switch
    {
        BookingStatus.Missing => Results.NotFound(new { message = "Session not found." }),
        BookingStatus.Closed => Results.Conflict(new { message = "This session has already started." }),
        BookingStatus.Full => Results.Conflict(new { message = "This session is fully booked." }),
        _ => Results.Created($"/api/sessions/{id}/bookings/{result.Id}", new { bookingId = result.Id })
    };
});

api.MapDelete("/sessions/{id:guid}/bookings/{bookingId:guid}",
    async (Guid id, Guid bookingId, BookingStore store, CancellationToken ct) =>
    {
        await store.CancelAsync(id, bookingId, ct);
        return Results.NoContent();
    });

app.Run();

static bool CodeMatches(HttpRequest request, string code)
{
    var actual = Encoding.UTF8.GetBytes(request.Headers["X-Staff-Code"].ToString());
    var expected = Encoding.UTF8.GetBytes(code);
    return CryptographicOperations.FixedTimeEquals(actual, expected);
}

record NewSession(string? Title, string? Description, string? Topic, string? Venue,
    DateTimeOffset StartsAt, int Capacity);
