# Alembic database migration script: d1e2f3a4b5c6 fix menu images and add new items.
"""fix mismatched menu images, add new menu items, and split across canteen_1 and canteen_2"""
from datetime import datetime, timezone
from alembic import op
import sqlalchemy as sa


revision = "d1e2f3a4b5c6"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None

IMAGE_FIXES = {
    "Poori Bhaji": "https://images.unsplash.com/photo-1789990642068-0840cf55e1cf?auto=format&fit=crop&w=900&q=82",
    "Paneer Paratha": "https://images.unsplash.com/photo-1788538397295-41114c76044d?auto=format&fit=crop&w=900&q=82",
    "Onion Uttapam": "https://images.unsplash.com/photo-1680359873724-8062c6806704?auto=format&fit=crop&w=900&q=82",
    "Pongal": "https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=82",
    "South Indian Veg Thali": "https://images.unsplash.com/photo-1789993496277-33397db03554?auto=format&fit=crop&w=900&q=82",
    "Rajma Rice": "https://images.unsplash.com/photo-1651959635591-570c7a56929e?auto=format&fit=crop&w=900&q=82",
    "Roti Combo": "https://images.unsplash.com/photo-1789994405563-b372d9a270c2?auto=format&fit=crop&w=900&q=82",
    "Veg Spring Rolls": "https://images.unsplash.com/photo-1515022376298-7333f33e704b?auto=format&fit=crop&w=900&q=82",
    "Pani Puri": "https://images.unsplash.com/photo-1781243680771-1fea4521e196?auto=format&fit=crop&w=900&q=82",
    "Onion Pakoda": "https://images.unsplash.com/photo-1765360024331-25b63e85272e?auto=format&fit=crop&w=900&q=82",
    "Sweet Lassi": "https://images.unsplash.com/photo-1650265929240-fbf163e0d003?auto=format&fit=crop&w=900&q=82",
    "Buttermilk": "https://images.unsplash.com/photo-1650265929240-fbf163e0d003?auto=format&fit=crop&w=900&q=82",
    "Tissue": "https://images.unsplash.com/photo-1651569243678-25970e297b0e?auto=format&fit=crop&w=900&q=82"
}

NEW_CATEGORIES = [
    "Sandwiches",
    "Culinary Range",
    "Frankie",
    "Hot Favourites",
    "Cold Refreshers",
    "Omelette & Quick Eats",
    "Burger",
    "Finer Juice and Chats",
    "Rolls",
    "Grill Sandwich",
    "Maggie",
    "Pasta",
    "Fun With Fruits",
    "Fresh Fruit Juice",
    "Shakes",
    "Tea & Coffee"
]

CANTEEN_1_CATEGORIES = [
    "Finer Juice and Chats",
    "Fresh Fruit Juice",
    "Fun With Fruits",
    "Grill Sandwich",
    "Maggie",
    "Pasta",
    "Rolls",
    "Shakes",
    "Tea & Coffee"
]

NEW_ITEMS = [
    {
        "canteen_id": "canteen_2",
        "name": "Veg Sandwich Grilled",
        "category": "Sandwiches",
        "price_paise": 4000,
        "description": "Crisp grilled bread layered with fresh vegetables and chutney.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Tomato",
            "Cucumber",
            "Onion",
            "Green chutney",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Aloo Masala Sandwich",
        "category": "Sandwiches",
        "price_paise": 4000,
        "description": "Toasted sandwich stuffed with spiced mashed potato masala.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Potato",
            "Onion",
            "Green chutney",
            "Spices",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Cheese Toast",
        "category": "Sandwiches",
        "price_paise": 4000,
        "description": "Golden toasted bread topped with melted cheese and seasoning.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cheese",
            "Butter",
            "Black pepper",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Single Egg Toast",
        "category": "Sandwiches",
        "price_paise": 4000,
        "description": "Crisp buttered toast layered with a seasoned single egg.",
        "image_url": "https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Egg",
            "Onion",
            "Butter",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Double Egg Toast",
        "category": "Sandwiches",
        "price_paise": 5000,
        "description": "Hearty toasted bread packed with a fluffy double-egg layer.",
        "image_url": "https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Eggs",
            "Onion",
            "Green chili",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Single Egg Cheese Toast",
        "category": "Sandwiches",
        "price_paise": 5500,
        "description": "Toasted bread with seasoned egg and melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Egg",
            "Cheese",
            "Butter",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Double Egg Cheese Toast",
        "category": "Sandwiches",
        "price_paise": 6500,
        "description": "Loaded double-egg toast finished with rich melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Eggs",
            "Cheese",
            "Butter",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Cheese Toast",
        "category": "Sandwiches",
        "price_paise": 7000,
        "description": "Savory spiced chicken and melted cheese on crisp toast.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Cheese",
            "Butter",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Egg Cheese Toast",
        "category": "Sandwiches",
        "price_paise": 8000,
        "description": "Protein-packed toast with spiced chicken, egg, and melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Egg",
            "Cheese",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Paneer Cheese Toast",
        "category": "Sandwiches",
        "price_paise": 7000,
        "description": "Spiced paneer and gooey melted cheese on golden toast.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Paneer",
            "Cheese",
            "Butter",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Cheese Sandwich",
        "category": "Sandwiches",
        "price_paise": 5500,
        "description": "Warm grilled sandwich filled with rich melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cheese",
            "Butter",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Sweet Corn Sandwich",
        "category": "Sandwiches",
        "price_paise": 5000,
        "description": "Creamy sweet corn and herbs grilled between crisp bread slices.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Sweet corn",
            "Mayonnaise",
            "Pepper",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chilly Cheese Sandwich",
        "category": "Sandwiches",
        "price_paise": 5000,
        "description": "Zesty green chili and melted cheese grilled to a crisp.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cheese",
            "Green chili",
            "Capsicum",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Sandwich",
        "category": "Sandwiches",
        "price_paise": 5500,
        "description": "Soft toasted sandwich filled with seasoned egg and herbs.",
        "image_url": "https://images.unsplash.com/photo-1531664412848-9610afed156c?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Egg",
            "Onion",
            "Pepper",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Cheese Sandwich",
        "category": "Sandwiches",
        "price_paise": 7000,
        "description": "Grilled egg sandwich layered with melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1531664412848-9610afed156c?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Egg",
            "Cheese",
            "Onion",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Veg Patti Sandwich",
        "category": "Sandwiches",
        "price_paise": 6000,
        "description": "Crispy vegetable patty with fresh veggies in grilled bread.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Vegetable patty",
            "Tomato",
            "Onion",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Patti Sandwich",
        "category": "Sandwiches",
        "price_paise": 7000,
        "description": "Golden chicken patty with lettuce and sauce in toasted bread.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken patty",
            "Lettuce",
            "Mayonnaise",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Paneer Sandwich",
        "category": "Sandwiches",
        "price_paise": 6500,
        "description": "Grilled sandwich stuffed with spiced paneer cubes and veggies.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Paneer",
            "Capsicum",
            "Onion",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Paneer Cheese Sandwich",
        "category": "Sandwiches",
        "price_paise": 8000,
        "description": "Seasoned paneer and extra melted cheese in a toasted sandwich.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Paneer",
            "Cheese",
            "Capsicum",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Club Sandwich Grilled",
        "category": "Sandwiches",
        "price_paise": 7000,
        "description": "Triple-decker grilled club sandwich with fresh veggies and chutney.",
        "image_url": "https://images.unsplash.com/photo-1637226566009-17725cf82a59?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Lettuce",
            "Tomato",
            "Cucumber",
            "Chutney",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Club Cheese Sandwich",
        "category": "Sandwiches",
        "price_paise": 8500,
        "description": "Triple-decker grilled club sandwich layered with melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1637226566009-17725cf82a59?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cheese",
            "Tomato",
            "Cucumber",
            "Lettuce",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Club Chicken Sandwich",
        "category": "Sandwiches",
        "price_paise": 9000,
        "description": "Triple-decker club sandwich stacked with spiced chicken and veggies.",
        "image_url": "https://images.unsplash.com/photo-1637226566009-17725cf82a59?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Lettuce",
            "Tomato",
            "Mayonnaise"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Sandwich",
        "category": "Sandwiches",
        "price_paise": 6500,
        "description": "Tender seasoned chicken grilled between crisp buttered bread.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Onion",
            "Mayonnaise",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Cheese Sandwich",
        "category": "Sandwiches",
        "price_paise": 8000,
        "description": "Spiced chicken and melted cheese grilled to golden perfection.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Cheese",
            "Mayonnaise",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Veg Noodles Sandwich",
        "category": "Sandwiches",
        "price_paise": 6000,
        "description": "Street-style grilled sandwich packed with spiced veg noodles.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Noodles",
            "Cabbage",
            "Carrot",
            "Sauces"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Noodles Sandwich",
        "category": "Sandwiches",
        "price_paise": 7000,
        "description": "Toasted sandwich stuffed with savory egg-tossed noodles.",
        "image_url": "https://images.unsplash.com/photo-1531664412848-9610afed156c?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Noodles",
            "Egg",
            "Vegetables",
            "Sauces"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Noodles Sandwich",
        "category": "Sandwiches",
        "price_paise": 8000,
        "description": "Crispy grilled sandwich filled with spicy chicken noodles.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Noodles",
            "Chicken",
            "Vegetables",
            "Sauces"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Veg Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 4000,
        "description": "Classic masala Maggi noodles tossed with fresh vegetables.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Masala seasoning",
            "Carrot",
            "Peas",
            "Onion"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Double Veg Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 7000,
        "description": "Generous double portion of hot vegetable masala Maggi.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Masala seasoning",
            "Mixed vegetables",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Cheese Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 5500,
        "description": "Steaming masala Maggi topped with creamy melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Cheese",
            "Masala seasoning",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Sweet Corn Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 5000,
        "description": "Hot masala Maggi cooked with juicy sweet corn kernels.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Sweet corn",
            "Masala seasoning",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Sweet Corn Cheese Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 6500,
        "description": "Creamy cheesy Maggi loaded with sweet corn.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Sweet corn",
            "Cheese",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Capsicum Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 5000,
        "description": "Masala Maggi stir-fried with crunchy green capsicum.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Capsicum",
            "Masala seasoning",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Tomato Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 5000,
        "description": "Tangy masala Maggi cooked with fresh chopped tomatoes.",
        "image_url": "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Tomato",
            "Masala seasoning",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Onion Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 5000,
        "description": "Savory masala Maggi tossed with saut\u00e9ed onions.",
        "image_url": "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Onion",
            "Masala seasoning",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 5500,
        "description": "Classic masala Maggi scrambled with seasoned egg.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Egg",
            "Masala seasoning",
            "Onion"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Cheese Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 7000,
        "description": "Scrambled egg Maggi finished with melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Egg",
            "Cheese",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Sweetcorn Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 7000,
        "description": "Masala Maggi cooked with egg and sweet corn.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Egg",
            "Sweet corn",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Paneer Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 6500,
        "description": "Spiced Maggi noodles tossed with soft paneer cubes.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Paneer",
            "Masala seasoning",
            "Vegetables"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Paneer Cheese Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 8000,
        "description": "Rich Maggi noodles with soft paneer and melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Paneer",
            "Cheese",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 6500,
        "description": "Flavorful masala Maggi cooked with tender spiced chicken.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Chicken",
            "Masala seasoning",
            "Onion"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Cheese Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 8000,
        "description": "Spiced chicken Maggi topped with rich melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Chicken",
            "Cheese",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken With Egg Noodles",
        "category": "Culinary Range",
        "price_paise": 8000,
        "description": "Hearty masala noodles loaded with tender chicken and egg.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Chicken",
            "Egg",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Special Veg Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 8500,
        "description": "House special veg Maggi with paneer, sweet corn, veggies, and cheese.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggi noodles",
            "Paneer",
            "Sweet corn",
            "Cheese",
            "Mixed vegetables"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Special Non Veg Maggi Noodles",
        "category": "Culinary Range",
        "price_paise": 10000,
        "description": "House special Maggi loaded with chicken, egg, cheese, and spices.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggi noodles",
            "Chicken",
            "Egg",
            "Cheese",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Veg Frankie Wrap",
        "category": "Frankie",
        "price_paise": 5000,
        "description": "Soft griddled wrap stuffed with spiced vegetables and tangy sauces.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Mixed vegetables",
            "Frankie masala",
            "Onion",
            "Chutney"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Aloo Frankie Wrap",
        "category": "Frankie",
        "price_paise": 5000,
        "description": "Warm wrap rolled with spiced potato filling and crunchy onions.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Potato",
            "Onion",
            "Frankie masala",
            "Chutney"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Frankie Wrap",
        "category": "Frankie",
        "price_paise": 6000,
        "description": "Griddled egg-coated wrap filled with onions and tangy masala.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Egg",
            "Onion",
            "Frankie masala",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Double Egg Frankie Wrap",
        "category": "Frankie",
        "price_paise": 7000,
        "description": "Hearty double-egg wrap rolled with spiced onions and sauce.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Eggs",
            "Onion",
            "Frankie masala",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Paneer Frankie Wrap",
        "category": "Frankie",
        "price_paise": 7000,
        "description": "Soft wrap filled with spiced paneer cubes, onions, and chutney.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Paneer",
            "Onion",
            "Capsicum",
            "Frankie masala"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Frankie Wrap",
        "category": "Frankie",
        "price_paise": 7000,
        "description": "Juicy spiced chicken rolled in a warm wrap with sauces.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Chicken",
            "Onion",
            "Frankie masala",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Single Egg Frankie",
        "category": "Frankie",
        "price_paise": 8000,
        "description": "Egg-lined wrap stuffed with seasoned chicken and tangy spices.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Chicken",
            "Egg",
            "Onion",
            "Frankie masala"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Double Egg Frankie",
        "category": "Frankie",
        "price_paise": 9000,
        "description": "Loaded double-egg wrap packed with spiced chicken and sauces.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Chicken",
            "Eggs",
            "Onion",
            "Frankie masala"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Nescafe Sunrise Coffee",
        "category": "Hot Favourites",
        "price_paise": 1500,
        "description": "Hot aromatic Nescafe Sunrise filter-style instant coffee.",
        "image_url": "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Nescafe Sunrise coffee",
            "Milk",
            "Water",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Nestea Cardamom Tea",
        "category": "Hot Favourites",
        "price_paise": 1500,
        "description": "Warm comforting milk tea infused with fragrant cardamom.",
        "image_url": "https://images.unsplash.com/photo-1571934811356-5cc061b6821f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Nestea cardamom tea",
            "Milk",
            "Water",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Hot Lemon Tea",
        "category": "Hot Favourites",
        "price_paise": 1500,
        "description": "Light, soothing hot black tea brightened with fresh lemon.",
        "image_url": "https://images.unsplash.com/photo-1606444006818-3e66c09f2724?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Tea",
            "Lemon",
            "Water",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Nestea Iced Lemon Tea",
        "category": "Cold Refreshers",
        "price_paise": 4000,
        "description": "Chilled, zesty Nestea iced lemon tea served over ice.",
        "image_url": "https://images.unsplash.com/photo-1681974913878-1c446bac7cf5?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Nestea iced lemon tea",
            "Cold water",
            "Ice",
            "Lemon"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Frappe Cold Coffee",
        "category": "Cold Refreshers",
        "price_paise": 6000,
        "description": "Thick, frothy chilled frappe cold coffee blended smooth.",
        "image_url": "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Coffee",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "French Fries",
        "category": "Omelette & Quick Eats",
        "price_paise": 7000,
        "description": "Crispy golden potato fries lightly tossed with salt.",
        "image_url": "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Potato",
            "Cooking oil",
            "Salt"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Omelette",
        "category": "Omelette & Quick Eats",
        "price_paise": 4000,
        "description": "Fluffy pan-cooked egg omelette with onion, chili, and herbs.",
        "image_url": "https://images.unsplash.com/photo-1563690449029-d6e1b8d6003d?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Eggs",
            "Onion",
            "Green chili",
            "Coriander",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Bread Omelette",
        "category": "Omelette & Quick Eats",
        "price_paise": 5000,
        "description": "Spiced egg omelette folded with golden buttered toast.",
        "image_url": "https://images.unsplash.com/photo-1788462612950-b4a7163d1d25?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Eggs",
            "Bread",
            "Onion",
            "Green chili",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Cheese Bread Omelette",
        "category": "Omelette & Quick Eats",
        "price_paise": 6500,
        "description": "Buttered bread omelette filled with gooey melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1788462612950-b4a7163d1d25?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Eggs",
            "Bread",
            "Cheese",
            "Onion",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Egg Omelette with Chicken",
        "category": "Omelette & Quick Eats",
        "price_paise": 6500,
        "description": "Savory fluffy omelette stuffed with spiced chicken pieces.",
        "image_url": "https://images.unsplash.com/photo-1563690449029-d6e1b8d6003d?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Eggs",
            "Chicken",
            "Onion",
            "Green chili",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Bread Omelette with Chicken",
        "category": "Omelette & Quick Eats",
        "price_paise": 7500,
        "description": "Toasted bread omelette loaded with seasoned chicken.",
        "image_url": "https://images.unsplash.com/photo-1788462612950-b4a7163d1d25?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Eggs",
            "Bread",
            "Chicken",
            "Onion",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Veg Nuggets",
        "category": "Omelette & Quick Eats",
        "price_paise": 7000,
        "description": "Crispy golden bite-sized vegetable nuggets served hot.",
        "image_url": "https://images.unsplash.com/photo-1776429970081-7b8d52506608?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Mixed vegetables",
            "Potato",
            "Breadcrumbs",
            "Spices",
            "Oil"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Veg Burger",
        "category": "Burger",
        "price_paise": 7000,
        "description": "Crispy spiced vegetable patty with fresh toppings in a toasted bun.",
        "image_url": "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Burger bun",
            "Vegetable patty",
            "Lettuce",
            "Tomato",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_2",
        "name": "Chicken Burger",
        "category": "Burger",
        "price_paise": 8000,
        "description": "Juicy crispy chicken patty with lettuce and creamy mayo in a bun.",
        "image_url": "https://images.unsplash.com/photo-1481070555726-e2fe8357725c?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Burger bun",
            "Chicken patty",
            "Lettuce",
            "Mayonnaise",
            "Seasoning"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Alu Puri",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crisp puris topped with spiced potato, chutneys, and sev.",
        "image_url": "https://images.unsplash.com/photo-1781243680771-1fea4521e196?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puri",
            "Potato",
            "Onion",
            "Chutney",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Bhel Puri",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crunchy puffed rice tossed with vegetables, sev, and tangy chutneys.",
        "image_url": "https://images.unsplash.com/photo-1586357507341-3fbe59f2a5d9?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puffed rice",
            "Sev",
            "Onion",
            "Tomato",
            "Tamarind chutney"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Pani Puri",
        "category": "Finer Juice and Chats",
        "price_paise": 3500,
        "description": "Crisp hollow puris stuffed with potato and tangy spiced mint water.",
        "image_url": "https://images.unsplash.com/photo-1781243680771-1fea4521e196?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puri",
            "Potato",
            "Chickpeas",
            "Mint water",
            "Tamarind"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Sev Puri",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Flat crisp puris loaded with potato, onions, chutneys, and fine sev.",
        "image_url": "https://images.unsplash.com/photo-1781243680771-1fea4521e196?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flat puri",
            "Potato",
            "Onion",
            "Sev",
            "Chutney"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Dahi Puri",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Stuffed puris topped with chilled sweet yogurt, chutneys, and sev.",
        "image_url": "https://images.unsplash.com/photo-1781243680771-1fea4521e196?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puri",
            "Curd",
            "Potato",
            "Tamarind chutney",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Samosa Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crushed hot samosa topped with chickpea curry, curd, and chutneys.",
        "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Samosa",
            "Chickpeas",
            "Curd",
            "Chutney",
            "Onion"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Kachori Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Flaky kachori topped with spiced gravy, chutneys, and crunchy sev.",
        "image_url": "https://images.unsplash.com/photo-1750767396956-da1796f33ad1?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Kachori",
            "Potato",
            "Curd",
            "Chutney",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Dahi Kachori",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crisp kachori drenched in chilled yogurt, spices, and sweet chutney.",
        "image_url": "https://images.unsplash.com/photo-1750767396956-da1796f33ad1?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Kachori",
            "Curd",
            "Tamarind chutney",
            "Sev",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Dahi Samosa",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Warm samosa topped with creamy chilled curd and tangy chutneys.",
        "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Samosa",
            "Curd",
            "Tamarind chutney",
            "Mint chutney",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Masala Puri",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crushed puris soaked in hot spiced green peas gravy with onions and sev.",
        "image_url": "https://images.unsplash.com/photo-1760263051323-fcd7da7040b0?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puri",
            "Green peas gravy",
            "Onion",
            "Tomato",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Peanut Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crunchy roasted peanuts tossed with onion, tomato, lemon, and chaat masala.",
        "image_url": "https://images.unsplash.com/photo-1586357507341-3fbe59f2a5d9?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Roasted peanuts",
            "Onion",
            "Tomato",
            "Lemon",
            "Chaat masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Kachori Plain",
        "category": "Finer Juice and Chats",
        "price_paise": 2000,
        "description": "Crisp, flaky golden kachori served with chutney.",
        "image_url": "https://images.unsplash.com/photo-1750767396956-da1796f33ad1?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flour",
            "Spiced lentil filling",
            "Oil",
            "Chutney"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Samosa Plain",
        "category": "Finer Juice and Chats",
        "price_paise": 2000,
        "description": "Hot, crispy spiced potato samosa served with chutney.",
        "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flour",
            "Potato",
            "Peas",
            "Spices",
            "Chutney"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Special Bhel",
        "category": "Finer Juice and Chats",
        "price_paise": 4500,
        "description": "Loaded house special bhel puri with extra chutneys, peanuts, and sev.",
        "image_url": "https://images.unsplash.com/photo-1586357507341-3fbe59f2a5d9?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puffed rice",
            "Sev",
            "Peanuts",
            "Onion",
            "Chutneys"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Corn Bhel",
        "category": "Finer Juice and Chats",
        "price_paise": 4500,
        "description": "Tangy bhel puri mixed with juicy sweet corn and chaat spices.",
        "image_url": "https://images.unsplash.com/photo-1586357507341-3fbe59f2a5d9?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puffed rice",
            "Sweet corn",
            "Onion",
            "Lemon",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Masala Papdi Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4500,
        "description": "Crisp papdi layered with spiced potato, chutneys, and masala.",
        "image_url": "https://images.unsplash.com/photo-1760263051323-fcd7da7040b0?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papdi",
            "Potato",
            "Onion",
            "Chutneys",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mix Masala Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4500,
        "description": "Flavorful street-style medley of crisp chaat, chutneys, and spices.",
        "image_url": "https://images.unsplash.com/photo-1760263051323-fcd7da7040b0?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papdi",
            "Puffed rice",
            "Potato",
            "Chutneys",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Jhalmuri Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4500,
        "description": "Zesty puffed rice tossed with mustard oil, peanuts, onion, and spices.",
        "image_url": "https://images.unsplash.com/photo-1586357507341-3fbe59f2a5d9?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Puffed rice",
            "Peanuts",
            "Onion",
            "Green chili",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Tikki Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crispy spiced potato tikki topped with curd, chutneys, and sev.",
        "image_url": "https://images.unsplash.com/photo-1750767396956-da1796f33ad1?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Potato tikki",
            "Curd",
            "Chutneys",
            "Onion",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Dahi Papdi Chat",
        "category": "Finer Juice and Chats",
        "price_paise": 4000,
        "description": "Crunchy papdi topped with chilled curd, potato, and tangy chutneys.",
        "image_url": "https://images.unsplash.com/photo-1781243680771-1fea4521e196?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papdi",
            "Curd",
            "Potato",
            "Tamarind chutney",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Samosa Chat (Small)",
        "category": "Finer Juice and Chats",
        "price_paise": 2000,
        "description": "Quick mini portion of classic samosa chaat with chutneys.",
        "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Samosa",
            "Chutney",
            "Onion",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Kachori Chat (Small)",
        "category": "Finer Juice and Chats",
        "price_paise": 2000,
        "description": "Quick mini portion of crisp kachori chaat with chutneys.",
        "image_url": "https://images.unsplash.com/photo-1750767396956-da1796f33ad1?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Kachori",
            "Chutney",
            "Onion",
            "Sev"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Roll",
        "category": "Rolls",
        "price_paise": 4000,
        "description": "Soft griddled wrap stuffed with spiced mixed vegetables and sauces.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Mixed vegetables",
            "Onion",
            "Sauce",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Cheese Roll",
        "category": "Rolls",
        "price_paise": 5500,
        "description": "Spiced vegetable roll layered with creamy melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Vegetables",
            "Cheese",
            "Onion",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Roll (2 Eggs)",
        "category": "Rolls",
        "price_paise": 6000,
        "description": "Flaky roll layered with a double-egg omelette, onions, and spices.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "2 Eggs",
            "Onion",
            "Chaat masala",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Paneer Roll",
        "category": "Rolls",
        "price_paise": 6000,
        "description": "Griddled wrap filled with seasoned paneer cubes and crunchy onions.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Paneer",
            "Onion",
            "Capsicum",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mushroom Roll",
        "category": "Rolls",
        "price_paise": 6000,
        "description": "Warm roll stuffed with saut\u00e9ed spiced mushrooms and veggies.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Mushroom",
            "Onion",
            "Spices",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chicken Roll",
        "category": "Rolls",
        "price_paise": 6500,
        "description": "Juicy spiced chicken rolled in soft flatbread with onions and chutney.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Chicken",
            "Onion",
            "Spices",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Paneer Roll",
        "category": "Rolls",
        "price_paise": 7000,
        "description": "Egg-lined wrap stuffed with seasoned paneer and tangy sauces.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Egg",
            "Paneer",
            "Onion",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Chicken Roll",
        "category": "Rolls",
        "price_paise": 7000,
        "description": "Egg-coated flatbread packed with tender spiced chicken and onions.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Egg",
            "Chicken",
            "Onion",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Paneer Cheese Roll",
        "category": "Rolls",
        "price_paise": 7000,
        "description": "Rich egg wrap filled with spiced paneer and melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Egg",
            "Paneer",
            "Cheese",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Paneer Cheese Roll",
        "category": "Rolls",
        "price_paise": 7500,
        "description": "Soft roll loaded with spiced paneer and generous melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1653379557259-48a725b08460?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Flatbread",
            "Paneer",
            "Cheese",
            "Onion",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chicken Cheese Roll",
        "category": "Rolls",
        "price_paise": 8000,
        "description": "Hearty spiced chicken roll finished with melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1666819615040-eff5e52c778a?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Flatbread",
            "Chicken",
            "Cheese",
            "Onion",
            "Sauce"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Omelet (2 Pcs)",
        "category": "Rolls",
        "price_paise": 2500,
        "description": "Hot two-egg pan-cooked omelette seasoned with onion and pepper.",
        "image_url": "https://images.unsplash.com/photo-1563690449029-d6e1b8d6003d?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "2 Eggs",
            "Onion",
            "Green chili",
            "Oil",
            "Salt"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Boiled Egg (2 Pcs)",
        "category": "Rolls",
        "price_paise": 2500,
        "description": "Two freshly boiled eggs served with pepper and salt.",
        "image_url": "https://images.unsplash.com/photo-1557965983-5b9fc9ab9014?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "2 Eggs",
            "Black pepper",
            "Salt"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Butter Milk",
        "category": "Rolls",
        "price_paise": 2000,
        "description": "Chilled, refreshing spiced buttermilk (chaas).",
        "image_url": "https://images.unsplash.com/photo-1650265929240-fbf163e0d003?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Yogurt",
            "Water",
            "Cumin",
            "Salt",
            "Coriander"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Gulab Jamun (2 Pcs)",
        "category": "Rolls",
        "price_paise": 3000,
        "description": "Two warm, soft milk-solid dumplings soaked in cardamom sugar syrup.",
        "image_url": "https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Khoya",
            "Sugar syrup",
            "Cardamom",
            "Ghee"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Bread Butter Jam",
        "category": "Grill Sandwich",
        "price_paise": 3500,
        "description": "Classic soft bread layered with creamy butter and sweet fruit jam.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Butter",
            "Fruit jam"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Plain Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 4000,
        "description": "Fresh vegetable sandwich with cucumber, tomato, onion, and chutney.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cucumber",
            "Tomato",
            "Onion",
            "Chutney"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Cheese Plain Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 4500,
        "description": "Simple, soft sandwich filled with sliced cheese and butter.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cheese",
            "Butter",
            "Pepper"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Spinach Corn Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 4500,
        "description": "Creamy spinach and sweet corn grilled between crisp bread slices.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Spinach",
            "Sweet corn",
            "Cream",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Paneer Tikka Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 5000,
        "description": "Smoky spiced paneer tikka grilled in crisp buttered bread.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Paneer tikka",
            "Capsicum",
            "Onion",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mushroom Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 5000,
        "description": "Savory saut\u00e9ed mushrooms and herbs in grilled bread.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Mushroom",
            "Onion",
            "Pepper",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Grill With Cheese",
        "category": "Grill Sandwich",
        "price_paise": 5000,
        "description": "Toasted vegetable sandwich topped with melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Mixed vegetables",
            "Cheese",
            "Chutney",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Cheese Grill",
        "category": "Grill Sandwich",
        "price_paise": 5500,
        "description": "Crisp grilled veg sandwich loaded with extra melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Vegetables",
            "Cheese",
            "Butter",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Fruit Grill Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 4000,
        "description": "Sweet and crisp grilled sandwich filled with fresh diced fruits.",
        "image_url": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Seasonal fruits",
            "Butter",
            "Cream"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Paneer Cheese Grill Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 5500,
        "description": "Grilled sandwich stuffed with spiced paneer and gooey cheese.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Paneer",
            "Cheese",
            "Capsicum",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Cheese Grill Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 4500,
        "description": "Golden-brown grilled cheese sandwich with melty center.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Cheese",
            "Butter",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Aloo Cheese Grill Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 4500,
        "description": "Spiced potato masala and melted cheese grilled to a crunch.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Potato masala",
            "Cheese",
            "Chutney",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Corn Cheese Grill Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 5000,
        "description": "Sweet corn and melted cheese grilled between golden bread slices.",
        "image_url": "https://images.unsplash.com/photo-1717398804885-a6c22b3e5c2f?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Bread",
            "Sweet corn",
            "Cheese",
            "Pepper",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 5000,
        "description": "Grilled sandwich filled with seasoned egg and crisp onions.",
        "image_url": "https://images.unsplash.com/photo-1531664412848-9610afed156c?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Egg",
            "Onion",
            "Pepper",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Omelet Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 5000,
        "description": "Fluffy masala omelette folded inside warm toasted bread.",
        "image_url": "https://images.unsplash.com/photo-1531664412848-9610afed156c?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Egg omelette",
            "Onion",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chicken Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 6500,
        "description": "Grilled sandwich packed with tender seasoned chicken and mayo.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Onion",
            "Mayonnaise",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Cheese Chicken Sandwich",
        "category": "Grill Sandwich",
        "price_paise": 6500,
        "description": "Spiced chicken and melted cheese grilled until golden crisp.",
        "image_url": "https://images.unsplash.com/photo-1705131186176-1c7cdb830815?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Bread",
            "Chicken",
            "Cheese",
            "Mayonnaise",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Maggie",
        "category": "Maggie",
        "price_paise": 4000,
        "description": "Hot masala Maggie noodles cooked with fresh vegetables.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggie noodles",
            "Masala",
            "Vegetables"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Corn Maggie",
        "category": "Maggie",
        "price_paise": 5000,
        "description": "Classic masala Maggie loaded with juicy sweet corn.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggie noodles",
            "Sweet corn",
            "Masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Maggie",
        "category": "Maggie",
        "price_paise": 5000,
        "description": "Steaming masala Maggie tossed with scrambled egg.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggie noodles",
            "Egg",
            "Masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Cheese Maggie",
        "category": "Maggie",
        "price_paise": 6500,
        "description": "Creamy, rich masala Maggie finished with melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggie noodles",
            "Cheese",
            "Masala",
            "Butter"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Paneer Maggie",
        "category": "Maggie",
        "price_paise": 6500,
        "description": "Spiced Maggie noodles topped with soft paneer cubes.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggie noodles",
            "Paneer",
            "Masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Masala Maggie",
        "category": "Maggie",
        "price_paise": 4000,
        "description": "Classic hot canteen-style masala Maggie noodles.",
        "image_url": "https://images.unsplash.com/photo-1789990661731-878e7aa4a2ca?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Maggie noodles",
            "Masala seasoning"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chicken Maggie",
        "category": "Maggie",
        "price_paise": 7000,
        "description": "Flavorful masala Maggie cooked with spiced chicken pieces.",
        "image_url": "https://images.unsplash.com/photo-1789999964582-b1c9b78c8488?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggie noodles",
            "Chicken",
            "Masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Cheese Maggie",
        "category": "Maggie",
        "price_paise": 6500,
        "description": "Scrambled egg Maggie topped with rich melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1761125064946-91354a5c65ac?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Maggie noodles",
            "Egg",
            "Cheese",
            "Masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Veg Pasta",
        "category": "Pasta",
        "price_paise": 5500,
        "description": "Penne pasta tossed in tangy creamy sauce with fresh vegetables.",
        "image_url": "https://images.unsplash.com/photo-1781332147533-aefdfe14dc2c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Penne pasta",
            "Vegetables",
            "Tomato-cream sauce",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Corn Pasta",
        "category": "Pasta",
        "price_paise": 6000,
        "description": "Creamy penne pasta loaded with sweet corn and Italian herbs.",
        "image_url": "https://images.unsplash.com/photo-1781332144863-62a26093b4bd?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Penne pasta",
            "Sweet corn",
            "Cream sauce",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Egg Pasta",
        "category": "Pasta",
        "price_paise": 6000,
        "description": "Savory spiced pasta tossed with scrambled egg and veggies.",
        "image_url": "https://images.unsplash.com/photo-1781332144863-62a26093b4bd?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Penne pasta",
            "Egg",
            "Sauce",
            "Spices"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Cheese Pasta",
        "category": "Pasta",
        "price_paise": 7000,
        "description": "Rich, indulgent penne pasta coated in creamy melted cheese.",
        "image_url": "https://images.unsplash.com/photo-1781332147533-aefdfe14dc2c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Penne pasta",
            "Cheese",
            "Cream sauce",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Paneer Pasta",
        "category": "Pasta",
        "price_paise": 7000,
        "description": "Creamy spiced pasta tossed with soft paneer cubes and herbs.",
        "image_url": "https://images.unsplash.com/photo-1781332147533-aefdfe14dc2c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Penne pasta",
            "Paneer",
            "Sauce",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chicken Pasta",
        "category": "Pasta",
        "price_paise": 8500,
        "description": "Hearty penne pasta cooked with tender chicken in creamy sauce.",
        "image_url": "https://images.unsplash.com/photo-1781332144863-62a26093b4bd?auto=format&fit=crop&w=900&q=82",
        "is_veg": False,
        "ingredients": [
            "Penne pasta",
            "Chicken",
            "Cream sauce",
            "Herbs"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Banana Delight",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Creamy chilled banana blend lightly sweetened and served cold.",
        "image_url": "https://images.unsplash.com/photo-1707219811295-0f283760668b?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Banana",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Coffee + Banana",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Energizing cold blend of rich coffee and ripe banana.",
        "image_url": "https://images.unsplash.com/photo-1707219811295-0f283760668b?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Coffee",
            "Banana",
            "Milk",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Coffee Banana Treat",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Smooth caf\u00e9-style coffee and banana chillers treat.",
        "image_url": "https://images.unsplash.com/photo-1707219811295-0f283760668b?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Coffee",
            "Banana",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Apple + Litchi Crush",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Refreshing chilled crush combining crisp apple and sweet litchi.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Apple",
            "Litchi",
            "Ice",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Apple Delight",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Smooth chilled apple delight drink served fresh.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Apple",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Apple Berry",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Fruity chilled blend of crisp apple and tangy berries.",
        "image_url": "https://images.unsplash.com/photo-1579954115563-e72bf1381629?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Apple",
            "Berries",
            "Ice",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Power Booster",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Nutrient-rich fruit and milk energy blend for campus breaks.",
        "image_url": "https://images.unsplash.com/photo-1707219811295-0f283760668b?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Banana",
            "Mixed fruits",
            "Milk",
            "Honey"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mix Crush",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Vibrant chilled mixed-fruit crush packed with natural flavors.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Mixed fruits",
            "Ice",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Papaya + Strawberry Crush",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Sweet papaya and juicy strawberry blended into a cool crush.",
        "image_url": "https://images.unsplash.com/photo-1579954115563-e72bf1381629?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papaya",
            "Strawberry",
            "Ice",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Milk Flavoured",
        "category": "Fun With Fruits",
        "price_paise": 4000,
        "description": "Chilled sweetened flavoured milk served cold.",
        "image_url": "https://images.unsplash.com/photo-1650265929240-fbf163e0d003?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Milk",
            "Natural flavouring",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Custard Fruit Bowl",
        "category": "Fun With Fruits",
        "price_paise": 5000,
        "description": "Chilled creamy vanilla custard loaded with fresh diced fruits.",
        "image_url": "https://images.unsplash.com/photo-1493770348161-369560ae357d?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Custard",
            "Apple",
            "Banana",
            "Papaya",
            "Pomegranate"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Apple Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 4000,
        "description": "Freshly pressed chilled apple juice.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Apple",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Moosambi Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Freshly squeezed sweet lime (mosambi) juice.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Sweet lime",
            "Salt",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Orange Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Freshly squeezed tangy orange juice served chilled.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Orange",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mix Fruit Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Refreshing blend of freshly pressed seasonal fruits.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Seasonal fruits",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Pineapple Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Sweet and tangy freshly extracted pineapple juice.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Pineapple",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Water Melon Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Cooling freshly blended watermelon juice served chilled.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Watermelon",
            "Mint",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Musk Melon Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Naturally sweet, smooth chilled muskmelon juice.",
        "image_url": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Muskmelon",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Papaya Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Thick, nourishing freshly blended ripe papaya juice.",
        "image_url": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papaya",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chikku Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Creamy, naturally sweet sapota (chikku) drink.",
        "image_url": "https://images.unsplash.com/photo-1707219811295-0f283760668b?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Chikku",
            "Milk",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Grape Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Freshly pressed sweet and tart grape juice.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Grapes",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Anar Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 4000,
        "description": "Freshly pressed ruby-red pomegranate (anar) juice.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Pomegranate",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Lemon / Ginger / Mint Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Zesty cooler with fresh lemon, ginger, and crushed mint.",
        "image_url": "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Lemon",
            "Ginger",
            "Mint",
            "Water",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Carrot Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Freshly pressed sweet and crisp carrot juice.",
        "image_url": "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Carrot",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Carrot and Beet Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Wholesome freshly pressed carrot and beetroot juice.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Carrot",
            "Beetroot",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Tomato / Mint / Carrot Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 3500,
        "description": "Refreshing savory-fresh blend of tomato, mint, and carrot.",
        "image_url": "https://images.unsplash.com/photo-1683166263544-e754e85c3e7c?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Tomato",
            "Mint",
            "Carrot",
            "Salt"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Lemon Juice",
        "category": "Fresh Fruit Juice",
        "price_paise": 2500,
        "description": "Classic chilled fresh lime juice, sweet or salted.",
        "image_url": "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Lemon",
            "Water",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Butter Milk",
        "category": "Fresh Fruit Juice",
        "price_paise": 2000,
        "description": "Cooling spiced buttermilk served chilled.",
        "image_url": "https://images.unsplash.com/photo-1650265929240-fbf163e0d003?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Yogurt",
            "Water",
            "Cumin",
            "Salt"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Fruit Bowl",
        "category": "Fresh Fruit Juice",
        "price_paise": 4500,
        "description": "Freshly cut assorted seasonal fruits served in a bowl.",
        "image_url": "https://images.unsplash.com/photo-1493770348161-369560ae357d?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Apple",
            "Papaya",
            "Watermelon",
            "Pineapple",
            "Banana"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Custard Fruit Bowl",
        "category": "Fresh Fruit Juice",
        "price_paise": 4500,
        "description": "Chilled fruit custard topped with fresh diced seasonal fruits.",
        "image_url": "https://images.unsplash.com/photo-1493770348161-369560ae357d?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Custard",
            "Seasonal fruits"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mango Lichi",
        "category": "Fresh Fruit Juice",
        "price_paise": 5000,
        "description": "Lush chilled blend of ripe mango and fragrant litchi.",
        "image_url": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Mango",
            "Litchi",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Pineapple Fruit Bowl",
        "category": "Fresh Fruit Juice",
        "price_paise": 4500,
        "description": "Freshly cut juicy pineapple cubes served chilled.",
        "image_url": "https://images.unsplash.com/photo-1506395308321-904a71783d60?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Pineapple",
            "Chaat masala"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Water Melon Bowl",
        "category": "Fresh Fruit Juice",
        "price_paise": 4500,
        "description": "Chilled, sweet diced watermelon bowl.",
        "image_url": "https://images.unsplash.com/photo-1506395308321-904a71783d60?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Watermelon"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Papaya Fruit Bowl",
        "category": "Fresh Fruit Juice",
        "price_paise": 4500,
        "description": "Freshly diced ripe papaya served in a bowl.",
        "image_url": "https://images.unsplash.com/photo-1506395308321-904a71783d60?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papaya"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Mango Shake",
        "category": "Shakes",
        "price_paise": 4000,
        "description": "Thick, creamy ripe mango milkshake served chilled.",
        "image_url": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Mango",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Papaya Shake",
        "category": "Shakes",
        "price_paise": 4000,
        "description": "Smooth, nourishing ripe papaya milkshake.",
        "image_url": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Papaya",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Lassi Sweet / Salt",
        "category": "Shakes",
        "price_paise": 3500,
        "description": "Chilled whisked yogurt lassi, available sweet or salted.",
        "image_url": "https://images.unsplash.com/photo-1650265929240-fbf163e0d003?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Yogurt",
            "Water",
            "Sugar or salt"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Strawberry Shake",
        "category": "Shakes",
        "price_paise": 4000,
        "description": "Creamy chilled milkshake blended with sweet strawberries.",
        "image_url": "https://images.unsplash.com/photo-1579954115563-e72bf1381629?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Strawberries",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Musk Melon Shake",
        "category": "Shakes",
        "price_paise": 4000,
        "description": "Cool, creamy muskmelon milkshake.",
        "image_url": "https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Muskmelon",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Chocolate Shake",
        "category": "Shakes",
        "price_paise": 5000,
        "description": "Rich, thick chilled chocolate milkshake.",
        "image_url": "https://images.unsplash.com/photo-1541658016709-82535e94bc69?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Cocoa",
            "Milk",
            "Sugar",
            "Ice"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Lemon Tea",
        "category": "Tea & Coffee",
        "price_paise": 1200,
        "description": "Hot, light black tea refreshed with a squeeze of lemon.",
        "image_url": "https://images.unsplash.com/photo-1606444006818-3e66c09f2724?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Tea",
            "Lemon",
            "Water",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Black Tea",
        "category": "Tea & Coffee",
        "price_paise": 1200,
        "description": "Crisp, freshly brewed hot black tea.",
        "image_url": "https://images.unsplash.com/photo-1793564480875-bcf3e7cd6697?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Tea leaves",
            "Water",
            "Sugar"
        ]
    },
    {
        "canteen_id": "canteen_1",
        "name": "Coffee",
        "category": "Tea & Coffee",
        "price_paise": 1500,
        "description": "Hot, freshly brewed canteen coffee.",
        "image_url": "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=900&q=82",
        "is_veg": True,
        "ingredients": [
            "Coffee",
            "Milk",
            "Water",
            "Sugar"
        ]
    }
]


def upgrade():
    conn = op.get_bind()
    now = datetime.now(timezone.utc)

    # 0. Ensure canteen names & second canteen enabled
    conn.execute(
        sa.text(
            "UPDATE canteen_settings "
            "SET canteen_name = :c1_name, "
            "    second_canteen_enabled = :enabled, "
            "    second_canteen_name = :c2_name, "
            "    updated_at = :now "
            "WHERE id = 1"
        ),
        {
            "c1_name": "TrayUP Canteen 1",
            "enabled": True,
            "c2_name": "TrayUP Canteen 2",
            "now": now,
        },
    )

    # 1. Fix mismatched image URLs on existing menu items and move starter items to canteen_2
    for name, image_url in IMAGE_FIXES.items():
        conn.execute(
            sa.text("UPDATE menu_items SET image_url = :image_url, updated_at = :now WHERE name = :name"),
            {"image_url": image_url, "now": now, "name": name},
        )

    conn.execute(
        sa.text("UPDATE menu_items SET canteen_id = 'canteen_2', updated_at = :now"),
        {"now": now},
    )

    # 2. Ensure new menu categories exist
    max_order = conn.execute(sa.text("SELECT COALESCE(MAX(sort_order), 0) FROM menu_categories")).scalar() or 0
    categories_table = sa.table(
        "menu_categories",
        sa.column("name", sa.String),
        sa.column("sort_order", sa.Integer),
        sa.column("created_at", sa.DateTime),
        sa.column("updated_at", sa.DateTime),
    )
    for offset, cat_name in enumerate(NEW_CATEGORIES, start=1):
        exists = conn.execute(
            sa.text("SELECT id FROM menu_categories WHERE LOWER(name) = LOWER(:name)"),
            {"name": cat_name},
        ).first()
        if exists is None:
            op.bulk_insert(
                categories_table,
                [{
                    "name": cat_name,
                    "sort_order": max_order + offset,
                    "created_at": now,
                    "updated_at": now,
                }],
            )

    # 3. Insert new menu items idempotently with their target canteen_id
    menu_items_table = sa.table(
        "menu_items",
        sa.column("canteen_id", sa.String),
        sa.column("name", sa.String),
        sa.column("category", sa.String),
        sa.column("price_paise", sa.Integer),
        sa.column("description", sa.Text),
        sa.column("image_url", sa.String),
        sa.column("is_available", sa.Boolean),
        sa.column("is_veg", sa.Boolean),
        sa.column("ingredients", sa.JSON),
        sa.column("reserved_quantity", sa.Integer),
        sa.column("created_at", sa.DateTime),
        sa.column("updated_at", sa.DateTime),
    )
    rows_to_insert = []
    for item in NEW_ITEMS:
        exists = conn.execute(
            sa.text("SELECT id FROM menu_items WHERE name = :name AND category = :category"),
            {"name": item["name"], "category": item["category"]},
        ).first()
        if exists is None:
            rows_to_insert.append({
                "canteen_id": item["canteen_id"],
                "name": item["name"],
                "category": item["category"],
                "price_paise": item["price_paise"],
                "description": item["description"],
                "image_url": item["image_url"],
                "is_available": True,
                "is_veg": item["is_veg"],
                "ingredients": item["ingredients"],
                "reserved_quantity": 0,
                "created_at": now,
                "updated_at": now,
            })
        else:
            conn.execute(
                sa.text(
                    "UPDATE menu_items "
                    "SET canteen_id = :canteen_id, "
                    "    is_veg = COALESCE(is_veg, :is_veg), "
                    "    updated_at = :now "
                    "WHERE id = :id"
                ),
                {
                    "canteen_id": item["canteen_id"],
                    "is_veg": item["is_veg"],
                    "now": now,
                    "id": exists[0],
                },
            )

    if rows_to_insert:
        op.bulk_insert(menu_items_table, rows_to_insert)

    if conn.dialect.name == "postgresql":
        conn.execute(
            sa.text(
                "SELECT setval(pg_get_serial_sequence('menu_items', 'id'), COALESCE(MAX(id), 1)) FROM menu_items;"
            )
        )
        conn.execute(
            sa.text(
                "SELECT setval(pg_get_serial_sequence('menu_categories', 'id'), COALESCE(MAX(id), 1)) FROM menu_categories;"
            )
        )


def downgrade():
    conn = op.get_bind()
    for item in NEW_ITEMS:
        conn.execute(
            sa.text("DELETE FROM menu_items WHERE name = :name AND category = :category"),
            {"name": item["name"], "category": item["category"]},
        )
    conn.execute(sa.text("UPDATE menu_items SET canteen_id = 'canteen_1'"))
