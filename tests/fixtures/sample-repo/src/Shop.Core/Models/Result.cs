namespace Shop.Core.Models;

public readonly record struct Result<T>(T Value, bool Success)
{
    public static Result<T> Ok(T value) => new(value, true);

    public static Result<T> Fail(T value) => new(value, false);
}
