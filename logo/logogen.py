import os
import numpy as np
from PIL import Image, ImageColor

INPUT_FILE = "logo.png"
OUTPUT_DIR = "generated_assets"
APP_BG_COLOR = "#0F172A"

def resize_and_pad(source_img, canvas_size, scale_factor):
    """Resizes the logo to fit a percentage of the canvas, keeping it perfectly centered."""
    canvas = Image.new("RGBA", canvas_size, (0, 0, 0, 0))
    
    target_width = int(canvas_size[0] * scale_factor)
    target_height = int(canvas_size[1] * scale_factor)
    
    aspect_ratio = source_img.height / source_img.width
    
    if aspect_ratio > 1: # Taller than wide
        new_height = target_height
        new_width = int(target_height / aspect_ratio)
    else: # Wider than tall
        new_width = target_width
        new_height = int(target_width * aspect_ratio)
        
    resized_logo = source_img.resize((new_width, new_height), Image.Resampling.LANCZOS)
    
    # Paste precisely in the middle of the new square canvas
    paste_x = (canvas_size[0] - new_width) // 2
    paste_y = (canvas_size[1] - new_height) // 2
    
    canvas.paste(resized_logo, (paste_x, paste_y), resized_logo)
    return canvas

def process_images():
    if not os.path.exists(INPUT_FILE):
        print(f"Error: Could not find '{INPUT_FILE}'. Please ensure it is in the same folder.")
        return

    if not os.path.exists(OUTPUT_DIR):
        os.makedirs(OUTPUT_DIR)

    print("Step 1: Removing dark background while preserving your manual centering...")
    
    original_img = Image.open(INPUT_FILE).convert("RGBA")
    data = np.array(original_img)
    
    # Sample the top-left pixel to find the exact dark background color
    pixels_rgb = data[:, :, :3].astype(np.float32)
    bg_color = pixels_rgb[0, 0]
    
    # Calculate color distance
    dist = np.linalg.norm(pixels_rgb - bg_color, axis=2)
    
    # Create the transparent alpha mask
    lower_bound = 30
    upper_bound = 80
    alpha = np.clip((dist - lower_bound) / (upper_bound - lower_bound) * 255, 0, 255).astype(np.uint8)
    
    # Hard cutoff to remove any faint noise/specks
    alpha[alpha < 50] = 0
    
    data[:, :, 3] = alpha
    
    # Notice we DO NOT crop here. We keep your exact manual dimensions.
    transparent_logo = Image.fromarray(data)
    transparent_logo.save(os.path.join(OUTPUT_DIR, "logo-transparent.png"))
    print("✓ Saved logo-transparent.png")

    print("Step 2: Generating perfectly sized Expo assets...")

    # Generate Standard Icon (1024x1024, Solid Background, 80% scale)
    icon_canvas = resize_and_pad(transparent_logo, (1024, 1024), 0.80)
    solid_icon = Image.new("RGBA", (1024, 1024), ImageColor.getcolor(APP_BG_COLOR, "RGB"))
    solid_icon.paste(icon_canvas, (0, 0), icon_canvas)
    solid_icon.save(os.path.join(OUTPUT_DIR, "icon.png"))
    print("✓ Saved icon.png")

    # Generate Adaptive Icon (1024x1024, Transparent Background, 55% scale for Android)
    adaptive_icon = resize_and_pad(transparent_logo, (1024, 1024), 0.55)
    adaptive_icon.save(os.path.join(OUTPUT_DIR, "adaptive-icon.png"))
    print("✓ Saved adaptive-icon.png")

    # Generate Notification Icon (96x96, Pure White, 75% scale)
    notif_canvas = resize_and_pad(transparent_logo, (96, 96), 0.75)
    
    # Extract the alpha mask and paint the visible area solid white
    alpha_mask = notif_canvas.split()[3]
    pure_white = Image.new("RGB", (96, 96), (255, 255, 255))
    white_logo = Image.merge("RGBA", (
        pure_white.split()[0], 
        pure_white.split()[1], 
        pure_white.split()[2], 
        alpha_mask
    ))
    white_logo.save(os.path.join(OUTPUT_DIR, "notification-icon.png"))
    print("✓ Saved notification-icon.png")

    print("\nSuccess! Copy the images from 'generated_assets' to your Expo 'assets' folder.")

if __name__ == "__main__":
    process_images()