namespace Shop.Core.Models;

public partial class Customer
{
    public string Name { get; set; } = "";

    public string Email { get; set; } = "";

    public string DisplayName() => $"{Name} <{Email}>";

    public bool HasEmail()
    {
        return Email.Contains('@');
    }

    partial void OnValidated();
}
