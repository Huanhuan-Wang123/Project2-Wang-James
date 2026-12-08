-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 08, 2026 at 03:59 AM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `project2_flooring_wj`
--

--
-- Dumping data for table `products`
--

INSERT INTO `products` (`product_id`, `product_name`, `flooring_type`, `manufacturer`, `material`, `color`, `unit_price`, `pricing_unit`, `product_dimensions`, `coverage_sqft_per_box`, `description`) VALUES
(2, 'Demo Oak', 'Hardwood', 'Demo Brand', 'Oak', 'Natural', 4.0000, 'sqft', NULL, NULL, NULL),
(3, 'Classic Solid Oak', 'Hardwood', 'Maple Grove Demo', 'Solid Oak', 'Natural', 7.5000, 'sqft', NULL, NULL, NULL),
(4, 'Natural Engineered Oak', 'Engineered Wood', 'Maple Grove Demo', 'Engineered Oak', 'Natural', 6.2500, 'sqft', NULL, NULL, NULL),
(5, 'Oak Look Laminate', 'Laminate', 'HomeStyle Demo', 'Laminate', 'Light Oak', 3.2500, 'sqft', NULL, NULL, NULL),
(6, 'Waterproof Vinyl Plank', 'Vinyl Plank', 'HomeStyle Demo', 'Vinyl', 'Gray Oak', 4.2500, 'sqft', NULL, NULL, NULL),
(7, 'Gray Porcelain Tile', 'Porcelain Tile', 'StoneCraft Demo', 'Porcelain', 'Gray', 3.9500, 'sqft', NULL, NULL, NULL);
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
