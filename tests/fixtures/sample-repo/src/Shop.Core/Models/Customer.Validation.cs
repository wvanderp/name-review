namespace Shop.Core.Models;

public partial class Customer
{
    public bool Validate()
    {
        var valid = HasEmail() && Name.Length > 0;
        if (valid)
        {
            OnValidated();
        }

        return valid;
    }

    partial void OnValidated()
    {
    }
}
