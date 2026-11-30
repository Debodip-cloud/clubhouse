# Clubhouse

A full-stack booking app for coding clubs, built with React, TypeScript,
ASP.NET Core, and PostgreSQL.

Staff can publish sessions and track capacity. Visitors can browse sessions,
book a place, and cancel their booking.

An integration test verifies that when two visitors request the last place
at the same time, exactly one booking succeeds. Cancelling it frees the place.

[Setup instructions and how to run the test](clubhouse/README.md)
