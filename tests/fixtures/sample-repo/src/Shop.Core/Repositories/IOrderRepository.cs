using Shop.Core.Models;

namespace Shop.Core.Repositories;

public interface IOrderRepository
{
    void Save(Order order);

    IEnumerable<Order> All();

    Order? Find(int id);
}
